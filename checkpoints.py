"""Per-turn snapshots of writes made by the local text tools. No Git dependency."""

from contextlib import contextmanager, ExitStack
import fcntl
import hashlib
import json
import os
from pathlib import Path
import re
import stat
import unicodedata
import uuid

from local_tools import MAX_FILE_BYTES, locked_parent, publish_bytes
from model_providers import _support_dir


def _digest(data):
    return hashlib.sha256(data).hexdigest()


def _identity(info):
    return [info.st_dev, info.st_ino]


def _fold(path):
    return unicodedata.normalize("NFC", str(path)).casefold()


def _relative(path):
    if (not isinstance(path, str) or not path or "\x00" in path or Path(path).is_absolute()
            or path != str(Path(path)) or path == "." or ".." in Path(path).parts):
        raise ValueError("检查点包含无效的相对路径")
    return Path(path)


@contextmanager
def _directory(name, parent=None, *, create=False):
    if create:
        try:
            os.mkdir(name, 0o700, dir_fd=parent)
        except FileExistsError:
            pass
    fd = os.open(name, os.O_RDONLY | os.O_DIRECTORY | os.O_NOFOLLOW, dir_fd=parent)
    try:
        if create and stat.S_IMODE(os.fstat(fd).st_mode) != 0o700:
            os.fchmod(fd, 0o700)
        yield fd
    finally:
        os.close(fd)


def _read(fd, name, limit=MAX_FILE_BYTES):
    flags = os.O_RDONLY | os.O_NOFOLLOW | os.O_NONBLOCK
    with os.fdopen(os.open(name, flags, dir_fd=fd), "rb") as stream:
        if not stat.S_ISREG(os.fstat(stream.fileno()).st_mode):
            raise ValueError("检查点只支持普通文件")
        data = stream.read(limit + 1)
        if len(data) > limit:
            raise ValueError("检查点文件异常过大")
        return data


def _current(parent, name):
    try:
        info = os.stat(name, dir_fd=parent, follow_symlinks=False)
    except FileNotFoundError:
        return None
    if not stat.S_ISREG(info.st_mode):
        raise ValueError(f"检查点路径不是普通文件，拒绝覆盖：{name}")
    # A file larger than the text tool's limit can only be an external change.
    digest = _digest(_read(parent, name)) if info.st_size <= MAX_FILE_BYTES else None
    return digest, info.st_size, stat.S_IMODE(info.st_mode)


def _expected(entry):
    return entry["sha256_after"], entry["bytes_after"], entry["mode_after"]


class CheckpointRecorder:
    def __init__(self, workspace, checkpoint_id):
        if not isinstance(checkpoint_id, str) or not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", checkpoint_id):
            raise ValueError("检查点 ID 无效")
        self.checkpoint_id = checkpoint_id
        self.workspace = Path(workspace).expanduser().resolve(strict=True)
        if not self.workspace.is_dir():
            raise ValueError("工作区须为已有目录")
        self.identity = _identity(self.workspace.stat())
        self.root = _support_dir().expanduser().resolve() / "checkpoints"
        self.files = {}
        self.created_dirs = {}

    @property
    def has_changes(self):
        return bool(self.files)

    def summary(self):
        return [{"path": row["path"], "action": row["action"], "bytes": row["bytes_after"]}
                for row in self.files.values()]

    @contextmanager
    def locked(self, *, write_target=None):
        """Always lock the checkpoint before any workspace directories, including in other workers."""
        create = write_target is not None
        if self.workspace.resolve(strict=True) != self.workspace or _identity(self.workspace.stat()) != self.identity:
            raise ValueError("工作区目录已被替换")
        if create:
            self._target(str(write_target.relative_to(self.workspace)))
            self.root.parent.mkdir(mode=0o700, parents=True, exist_ok=True)
        with _directory(self.root, create=create) as base:
            with _directory(self.checkpoint_id, base, create=create) as folder:
                fcntl.flock(folder, fcntl.LOCK_EX)
                if not os.path.samestat(os.fstat(folder), os.stat(self.checkpoint_id, dir_fd=base, follow_symlinks=False)):
                    raise ValueError("检查点目录已被替换")
                self._folder = folder
                self._base = base
                self._load(create)
                yield

    def _target(self, path):
        target = self.workspace / _relative(path)
        if Path(_fold(target)).is_relative_to(Path(_fold(self.root))):
            raise ValueError("不能通过检查点操作备份目录")
        return target

    def _load(self, create):
        try:
            raw = _read(self._folder, "manifest.json", limit=16 * 1024 * 1024)
        except FileNotFoundError:
            if not create or self.has_changes:
                raise ValueError("未找到检查点清单")
            self.files = {}
            self.created_dirs = {}
            return
        data = json.loads(raw)
        if (not isinstance(data, dict) or data.get("version") != 1 or data.get("id") != self.checkpoint_id
                or data.get("workspace") != str(self.workspace) or data.get("identity") != self.identity):
            raise ValueError("检查点与当前工作区不匹配")
        rows = data.get("files")
        dirs = data.get("created_dirs")
        if not isinstance(rows, list) or not isinstance(dirs, dict):
            raise ValueError("检查点清单损坏")
        files = {}
        for row in rows:
            if not isinstance(row, dict):
                raise ValueError("检查点文件记录损坏")
            path = row.get("path")
            self._target(path)
            existed = row.get("existed")
            if (path in files or type(existed) is not bool
                    or row.get("action") != ("modified" if existed else "created")
                    or type(row.get("mode_after")) is not int or not 0 <= row["mode_after"] <= 0o7777
                    or type(row.get("bytes_after")) is not int or not 0 <= row["bytes_after"] <= MAX_FILE_BYTES
                    or not re.fullmatch("[0-9a-f]{64}", str(row.get("sha256_after")))
                    or (existed and (type(row.get("mode")) is not int or not 0 <= row["mode"] <= 0o7777
                                     or not re.fullmatch(r"blobs/[0-9a-f]{32}\.bak", str(row.get("blob")))
                                     or not re.fullmatch("[0-9a-f]{64}", str(row.get("sha256_before")))))):
                raise ValueError("检查点文件记录损坏")
            files[path] = row
        parents = {str(parent) for path, row in files.items() if not row["existed"] for parent in Path(path).parents}
        for path, identity in dirs.items():
            self._target(path)
            if (path not in parents or not isinstance(identity, list) or len(identity) != 2
                    or not all(type(n) is int for n in identity)):
                raise ValueError("检查点目录记录损坏")
        self.files, self.created_dirs = files, dirs

    def _save(self):
        data = {"version": 1, "id": self.checkpoint_id, "workspace": str(self.workspace),
                "identity": self.identity, "files": list(self.files.values()),
                "created_dirs": self.created_dirs}
        publish_bytes(self._folder, "manifest.json", json.dumps(data, ensure_ascii=False).encode("utf-8"))

    @contextmanager
    def record(self, target, parent, original, data, mode, created):
        """Persist the preimage before publishing. Roll metadata back on a failed atomic write."""
        path = str(target.relative_to(self.workspace))
        self._target(path)
        current = _current(parent, target.name)
        if original is None:
            if current is not None:
                raise FileExistsError(f"目标文件已存在：{path}")
        elif current != (_digest(original), len(original), mode):
            raise ValueError(f"写入前文件已变化：{path}")
        # APFS may resolve differently spelled names to the same file. Preserve
        # the first spelling in the manifest without conflating case-sensitive files.
        if current is not None and path not in self.files:
            for recorded in self.files:
                if _fold(recorded) == _fold(path) and target.samefile(self.workspace / recorded):
                    path = recorded
                    break
        previous = self.files.get(path)
        if previous and current != _expected(previous):
            raise ValueError(f"文件已在本轮操作以外发生变化：{path}")
        row = dict(previous) if previous else {
            "path": path, "existed": original is not None,
            "action": "created" if original is None else "modified",
        }
        if previous is None and original is not None:
            name = uuid.uuid4().hex + ".bak"
            with _directory("blobs", self._folder, create=True) as blobs:
                publish_bytes(blobs, name, original, create=True)
            row.update(blob="blobs/" + name, mode=mode, sha256_before=_digest(original))
        row.update(sha256_after=_digest(data), bytes_after=len(data), mode_after=mode)
        prior_dirs = self.created_dirs
        self.created_dirs = {**prior_dirs, **(created or {})}
        self.files[path] = row
        try:
            self._save()
            if _current(parent, target.name) != current:
                raise ValueError(f"备份期间文件已变化：{path}")
            yield
        except BaseException as exc:
            # A signal or a temp-file cleanup error can arrive *after* the link/rename.
            # Keep the durable preimage whenever publication might have succeeded.
            if not isinstance(exc, FileExistsError) and _current(parent, target.name) == _expected(row):
                raise
            if previous is None:
                del self.files[path]
            else:
                self.files[path] = previous
            self.created_dirs = prior_dirs
            self._save()
            if previous is None and original is not None:
                with _directory("blobs", self._folder) as blobs:
                    os.unlink(name, dir_fd=blobs)
            raise

    def _backup(self, row):
        if row["existed"]:
            with _directory("blobs", self._folder) as blobs:
                data = _read(blobs, Path(row["blob"]).name)
            if _digest(data) != row["sha256_before"]:
                raise ValueError(f"检查点备份校验失败：{row['path']}")
            return data
        return None

    def verify_files(self):
        if not self.has_changes and not (self.root / self.checkpoint_id / "manifest.json").exists():
            return
        # Reload into a separate reader. A changed manifest must not replace the
        # original in-memory file list used for the desktop confirmation.
        reader = CheckpointRecorder(self.workspace, self.checkpoint_id)
        with reader.locked():
            if reader.identity != self.identity or reader.files != self.files or reader.created_dirs != self.created_dirs:
                raise ValueError("本轮检查点记录已变化")
            for path, row in self.files.items():
                reader._backup(row)
                target = self._target(path)
                with locked_parent(self.workspace, target) as fd:
                    if _current(fd, target.name) != _expected(row):
                        raise ValueError(f"文件与本轮写入结果不一致：{path}")


def inspect_checkpoint(workspace, checkpoint_id):
    recorder = CheckpointRecorder(workspace, checkpoint_id)
    with recorder.locked():
        return recorder.summary()


def restore_checkpoint(workspace, checkpoint_id, force=False, *, expected_paths=None, selected=None, confirmations=None):
    recorder = CheckpointRecorder(workspace, checkpoint_id)
    with recorder.locked(), ExitStack() as stack:
        if expected_paths is not None and (not isinstance(expected_paths, list) or expected_paths != list(recorder.files)):
            raise ValueError("检查点文件列表已变化，请重新确认后再恢复")
        if selected is not None and (not isinstance(selected, list) or not selected or
                                     not all(isinstance(x, str) and x in recorder.files for x in selected)
                                     or len(set(selected)) != len(selected)):
            raise ValueError("请重新选择需要撤回的文件")
        conflicts, plan, locks = [], [], set()
        # Validate every backup and target first. Even a forced restore cannot follow links.
        for path, row in recorder.files.items():
            if selected is not None and path not in selected:
                continue
            target = recorder._target(path)
            data = recorder._backup(row)
            try:
                parent = stack.enter_context(locked_parent(recorder.workspace, target, locks=locks))
            except FileNotFoundError:
                parent = None
            current = _current(parent, target.name) if parent is not None else None
            if current != _expected(row):
                conflicts.append(path)
            plan.append((target, parent, data, current, row))
        if conflicts and force is not True:
            if not isinstance(confirmations, dict) or set(confirmations) != set(conflicts):
                return [], conflicts
            for target, parent, data, current, row in plan:
                if row["path"] in conflicts and ((current and not current[0]) or
                        confirmations[row["path"]] != _digest(repr(current).encode())):
                    raise ValueError("确认后文件又有变化，未恢复。请重新核对")
            # Always preserve post-delivery edits before applying an explicit override.
            for target, parent, data, current, row in plan:
                if row["path"] in conflicts and current is not None:
                    copy = target.stem[:42] + "-人工修改-" + uuid.uuid4().hex[:10] + target.suffix
                    publish_bytes(parent, copy, _read(parent, target.name), mode=0o600, create=True)
        for target, parent, data, current, row in plan:
            if parent is not None and _current(parent, target.name) != current:
                raise ValueError(f"恢复期间文件已变化：{row['path']}")
            if data is not None:
                if parent is None:
                    parent = stack.enter_context(locked_parent(recorder.workspace, target, created={}, locks=locks))
                publish_bytes(parent, target.name, data, mode=row["mode"], create=current is None)
            elif current is not None:
                os.unlink(target.name, dir_fd=parent)
        # Prune only empty directories we created, identified by device and inode.
        for path in sorted(recorder.created_dirs, key=lambda p: p.count("/"), reverse=True):
            if selected is not None and not any(Path(path) in Path(x).parents for x in selected):
                continue
            target = recorder._target(path)
            try:
                with locked_parent(recorder.workspace, target, locks=locks) as fd:
                    info = os.stat(target.name, dir_fd=fd, follow_symlinks=False)
                    if stat.S_ISDIR(info.st_mode) and _identity(info) == recorder.created_dirs[path]:
                        os.rmdir(target.name, dir_fd=fd)
            except OSError:
                pass
        return [row["path"] for *_, row in plan], []


def discard_checkpoint(workspace, checkpoint_id):
    recorder = CheckpointRecorder(workspace, checkpoint_id)
    with recorder.locked():
        try:
            with _directory("blobs", recorder._folder) as blobs:
                for row in recorder.files.values():
                    if row["existed"]:
                        try:
                            os.unlink(Path(row["blob"]).name, dir_fd=blobs)
                        except FileNotFoundError:
                            pass
            os.rmdir("blobs", dir_fd=recorder._folder)
        except FileNotFoundError:
            pass
        os.unlink("manifest.json", dir_fd=recorder._folder)
        os.rmdir(checkpoint_id, dir_fd=recorder._base)
