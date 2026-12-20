"""Local Git worktrees and base-to-working-tree review for desktop conversations."""
from contextlib import ExitStack, contextmanager
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import stat
import subprocess
import sys
import tempfile
import unicodedata
import uuid


GIT = ["/usr/bin/git", "--no-pager", "--literal-pathspecs", "-c", "core.hooksPath=/dev/null",
       "-c", "core.fsmonitor=false", "-c", "core.quotePath=false", "-c", "core.bigFileThreshold=16m",
       "-c", "diff.suppressBlankEmpty=false"]
DIFF = ["diff", "--no-color", "--no-ext-diff", "--no-textconv", "--no-renames"]
HUNK = re.compile(rb"^@@ -(\d+)(?:,\d+)? \+(\d+)(?:,\d+)? @@")
PAGE_SIZE = 250


def environment():
    env = {k: v for k, v in os.environ.items() if not k.startswith("GIT_")}
    env.update(LC_ALL="C", GIT_OPTIONAL_LOCKS="0", GIT_TERMINAL_PROMPT="0",
               GIT_ALLOW_PROTOCOL="", GIT_NO_LAZY_FETCH="1", GIT_LFS_SKIP_SMUDGE="1")
    return env


def git(directory, *args, env=None, data=None, allow_no_match=False):
    proc = subprocess.run([*GIT, *args], cwd=directory, env=env or environment(), input=data,
                          stdin=subprocess.DEVNULL if data is None else None,
                          stdout=subprocess.PIPE, stderr=subprocess.PIPE)
    if proc.returncode and not (allow_no_match and proc.returncode == 1):
        raise ValueError(proc.stderr.decode("utf-8", "replace").strip()[:800] or "Git 操作未完成。")
    return proc.stdout


def field(directory, *args, env=None):
    return git(directory, *args, env=env).removesuffix(b"\n").decode()


def inspect_repo(source):
    try:
        root = str(Path(field(source, "rev-parse", "--show-toplevel")).resolve(strict=True))
    except (OSError, ValueError) as exc:
        raise ValueError("请选择已有 Git 仓库的工作目录。") from exc
    try:
        base = field(root, "rev-parse", "--verify", "HEAD^{commit}")
    except ValueError as exc:
        raise ValueError("这个仓库还没有提交。请先在仓库中创建首个提交，再建立独立工作区。") from exc
    return {"repository": root, "commonDir": field(root, "rev-parse", "--path-format=absolute", "--git-common-dir"),
            "base": base, "branch": field(root, "branch", "--show-current") or "分离的 HEAD"}


def verify(link, requested=None):
    message = "这段聊天的 Git 工作区已移动或已切换分支。请恢复原目录和分支后重试。"
    try:
        path = Path(link["path"]).resolve(strict=True)
        branch = field(path, "branch", "--show-current") or "分离的 HEAD"
        if (requested is not None and Path(requested).resolve(strict=True) != path
                or str(path) != field(path, "rev-parse", "--show-toplevel")
                or field(path, "rev-parse", "--absolute-git-dir") != link["gitDir"]
                or field(path, "rev-parse", "--path-format=absolute", "--git-common-dir") != link["commonDir"]
                or branch != link["branch"]):
            raise ValueError(message)
    except (OSError, ValueError, KeyError) as exc:
        raise ValueError(message) from exc
    return path


def create_one(info, storage, name):
    slug = re.sub(r"[^\w-]+", "-", name, flags=re.UNICODE).strip("-_")[:32] or "agent"
    leaf = slug + "-" + uuid.uuid4().hex[:12]
    branch = "local-agent/" + leaf
    path = (Path(storage) / leaf).resolve()
    # Populate the checkout before allocating its branch. Failed checkout filters
    # can otherwise leave a branch behind even when Git removes the directory.
    git(info["repository"], "worktree", "add", "-q", "--detach", str(path), info["base"])
    try:
        git_dir = field(path, "rev-parse", "--absolute-git-dir")
        git(path, "switch", "-q", "-c", branch)
        return {**info, "path": str(path), "branch": branch, "gitDir": git_dir,
                "repositoryBranch": info["branch"]}
    except (ValueError, OSError):
        git(info["repository"], "worktree", "remove", str(path))
        raise


def rollback(links, storage):
    errors = []
    for link in reversed(links):
        try:
            path = verify(link)
            if path.parent != Path(storage).resolve() or field(path, "rev-parse", "HEAD") != link["base"]:
                raise ValueError("工作区已被使用。")
            git(link["repository"], "worktree", "remove", str(path))
            git(link["repository"], "update-ref", "-d", "refs/heads/" + link["branch"], link["base"])
        except (OSError, ValueError) as exc:
            errors.append(link["path"] + " · " + str(exc))
    if errors:
        raise ValueError("请在 Git 中检查这些已保留的工作区：" + "\n".join(errors))
    return True


def create(info, storage, names):
    current = inspect_repo(info["repository"])
    if current != info:
        raise ValueError("项目的起点已变化，请刷新后重新创建。")
    if not names or any(not isinstance(name, str) or not name.strip() for name in names):
        raise ValueError("请至少选择一位 Agent。")
    storage = Path(storage).resolve()
    if storage.is_relative_to(Path(current["repository"])):
        raise ValueError("工作区存储目录位于所选仓库内部。请选择更具体的项目目录。")
    storage.mkdir(mode=0o700, parents=True, exist_ok=True)
    links = []
    try:
        for name in names:
            links.append(create_one(current, storage, name))
        return links
    except (ValueError, OSError):
        rollback(links, storage)
        raise


def files(link, *, scope=()):
    path = verify(link)
    fields = git(path, *DIFF, "--name-status", "-z", link["base"], "--", *scope).split(b"\0")[:-1]
    changed = {p: status.decode() for status, p in zip(fields[::2], fields[1::2])}
    for p in git(path, "ls-files", "--others", "--exclude-standard", "-z", "--", *scope).split(b"\0")[:-1]:
        changed.setdefault(p, "?")
    return [{"path": p.decode(), "status": changed[p]} for p in sorted(changed)]


def desk_snapshot(source, link=None):
    """Read the conversation's directory only. Never stage or create a baseline."""
    directory = Path(source).resolve(strict=True)
    unborn = False
    if link:
        root = verify(link, directory)
    else:
        try:
            root = Path(field(directory, "rev-parse", "--show-toplevel")).resolve(strict=True)
        except ValueError:
            return {"link": None, "files": [], "unborn": False}
        base = "HEAD"
        if not git(root, "rev-parse", "--verify", "--quiet", "HEAD^{commit}", allow_no_match=True):
            # Empty tree hashing without -w handles both SHA-1 and SHA-256.
            field(root, "symbolic-ref", "HEAD")
            base = git(root, "hash-object", "-t", "tree", "--stdin", data=b"").decode().strip()
            unborn = True
        link = {"path": str(root), "repository": str(root), "base": base,
                "branch": field(root, "branch", "--show-current") or "分离的 HEAD",
                "commonDir": field(root, "rev-parse", "--path-format=absolute", "--git-common-dir"),
                "gitDir": field(root, "rev-parse", "--absolute-git-dir")}
    scope = () if root == directory else (str(directory.relative_to(root)),)
    return {"link": link, "files": files(link, scope=scope), "unborn": unborn}


def diff_lines(link, name):
    path = Path(link["path"])
    entry = next((f for f in files(link) if f["path"] == name), None)
    if entry is None or Path(name).is_absolute() or ".." in Path(name).parts:
        raise ValueError("文件的改动已变化，请刷新文件列表。")
    target = path / name
    flags = [*DIFF, "--unified=3", "--src-prefix=a/", "--dst-prefix=b/",
             "--output-indicator-new=+", "--output-indicator-old=-", "--output-indicator-context= "]
    if entry["status"] == "?":
        if not target.parent.resolve().is_relative_to(path):
            raise ValueError("文件已移出工作区，请刷新。")
        if not target.is_symlink() and not target.is_file():
            return
        args = [*flags, "--no-index", "--", "/dev/null", "./" + name]
    else:
        args = [*flags, link["base"], "--", name]
    with subprocess.Popen([*GIT, *args], cwd=path, env=environment(), stdin=subprocess.DEVNULL,
                          stdout=subprocess.PIPE, stderr=subprocess.DEVNULL) as proc:
        try:
            old = new = None
            for raw in proc.stdout:
                raw = raw.removesuffix(b"\n")
                match = HUNK.match(raw)
                if match:
                    old, new = map(int, match.groups())
                    yield {"kind": "hunk", "text": raw[:600].decode("utf-8", "replace")}
                    continue
                if old is None or not raw or raw[:1] not in (b"+", b"-", b" "):
                    continue
                kind = {b"+": "add", b"-": "remove", b" ": "context"}[raw[:1]]
                content = raw[1:]
                line = {"kind": kind, "text": content[:8192].decode("utf-8", "replace"),
                        "digest": hashlib.sha256(content).hexdigest(), "clipped": len(content) > 8192}
                if kind != "add":
                    line["old"] = old
                    old += 1
                if kind != "remove":
                    line["new"] = new
                    new += 1
                yield line
            code = proc.wait()
            if code and not (code == 1 and entry["status"] == "?"):
                raise ValueError("读取文件差异失败，请刷新后重试。")
        finally:
            if proc.poll() is None:
                proc.kill()


def page(link, name, offset=0):
    if type(offset) is not int or offset < 0:
        raise ValueError("无效的行位置。")
    rows = []
    iterator = diff_lines(link, name)
    try:
        for index, row in enumerate(iterator):
            if index < offset:
                continue
            if len(rows) == PAGE_SIZE:
                return {"lines": rows, "nextOffset": index}
            rows.append(row)
    finally:
        iterator.close()
    return {"lines": rows, "nextOffset": None}


def stale_reviews(link, reviews):
    verify(link)
    groups, stale = {}, set()

    def anchor(row):
        return tuple(row.get(key) for key in ("kind", "old", "new", "digest"))

    for index, review in enumerate(reviews):
        baseline = review.get("baseline") or link["base"]
        if (baseline not in (link["base"], "HEAD") or not review["line"].get("digest")
                or review.get("branch") not in (None, link["branch"]) or review.get("gitDir") not in (None, link["gitDir"])):
            stale.add(index)
            continue
        pending = groups.setdefault((baseline, review["file"]), {})
        pending.setdefault(anchor(review["line"]), []).append(index)
    for (base, name), pending in groups.items():
        iterator = diff_lines({**link, "base": base}, name)
        try:
            for row in iterator:
                pending.pop(anchor(row), None)
                if not pending:
                    break
        except (ValueError, OSError):
            # Deleted files and unreadable diffs cannot authenticate an anchor.
            pass
        finally:
            iterator.close()
        for indices in pending.values():
            stale.update(indices)
    return sorted(stale)


def check_line(link, name, anchor):
    if stale_reviews(link, [{"file": name, "line": anchor}]):
        raise ValueError("所选代码行已经变化。请刷新，重新选择反馈的位置。")
    return True


def managed_checkout(link, storage):
    path = verify(link)
    storage = Path(storage)
    repo = Path(link["repository"]).resolve(strict=True)
    branch = link["branch"]
    admin = Path(link["gitDir"])
    if (storage.is_symlink() or path != Path(link["path"]) or path.parent != storage.resolve(strict=True)
            or path.is_relative_to(repo) or repo.is_relative_to(path) or repo != Path(link["repository"])
            or branch != "local-agent/" + path.name
            or not re.fullmatch(r"[\w-]+-[0-9a-f]{12}", path.name)
            or field(repo, "rev-parse", "--show-toplevel") != str(repo)
            or field(repo, "rev-parse", "--path-format=absolute", "--git-common-dir") != link["commonDir"]
            or admin.parent != Path(link["commonDir"]) / "worktrees"
            or (admin / (admin / "gitdir").read_text().removesuffix("\n")).resolve() != path / ".git"):
        raise ValueError("只能操作此应用管理的独立工作树。")
    return path, repo


def remove(link, storage, delete_unmerged=False):
    path, repo = managed_checkout(link, storage)
    branch = link["branch"]
    tip = field(path, "rev-parse", "HEAD")
    ref = "refs/heads/" + branch
    # Keep the last reference to any commit unless the deletion dialog explicitly included it.
    containing = field(repo, "for-each-ref", "--contains", tip, "--format=%(refname)",
                       "refs/heads", "refs/tags", "refs/remotes").splitlines()
    can_delete = delete_unmerged is True or any(other != ref for other in containing)
    git(repo, "worktree", "remove", "--force", "--", str(path))
    if not can_delete:
        return {"branchRemoved": False}
    # Removing the checkout has succeeded. Report a ref failure separately so the app
    # never restores a chat pointing at a directory that has already been deleted.
    try:
        current = field(repo, "for-each-ref", "--format=%(objectname)", ref)
        if current:
            if current != tip or field(repo, "for-each-ref", "--format=%(worktreepath)", ref):
                raise ValueError("分支已变化或正在另一个工作树中使用。")
            git(repo, "update-ref", "-d", ref, tip)
    except (OSError, ValueError) as exc:
        return {"branchRemoved": False, "warning": "工作树已清理，分支 " + branch + " 已保留。\n" + str(exc)}
    return {"branchRemoved": True}


def check_identity(path, message):
    if not isinstance(message, str) or not message.strip():
        raise ValueError("请填写提交说明。")
    for key in ("user.name", "user.email"):
        try:
            if not field(path, "config", "--get", key).strip():
                raise ValueError()
        except ValueError as exc:
            raise ValueError("请先为 Git 配置 " + key + "，再提交改动。") from exc


def commit(link, message, expected_tree=None):
    path = verify(link)
    check_identity(path, message)
    if not files({**link, "base": "HEAD"}):
        raise ValueError("当前没有待提交的改动。")
    git(path, "add", "-A")
    if expected_tree and field(path, "write-tree") != expected_tree:
        raise ValueError("方案在暂存时已变化，已停止提交。请重新检查。")
    try:
        git(path, "commit", "-m", message.strip())
    except ValueError as exc:
        raise ValueError("Git 已暂存改动，提交未完成。\n" + str(exc)) from exc
    return field(path, "rev-parse", "--short", "HEAD")


DIRTY_MAIN = "主仓库有未提交的本地修改，请先提交或暂存后再合入胜出方案。"
NO_CHANGES = "该方案没有任何文件改动"
STALE_MERGE = "主仓库或方案已变化，请重新检查后确认合入。"


def preview_environment(path):
    """Never run configured filters or merge commands when inspecting a proposal."""
    keys = git(path, "config", "--null", "--name-only", "--get-regexp",
               r"^(filter\..*\.(clean|smudge|process)|merge\..*\.driver)$", allow_no_match=True)
    overrides, filters = {}, set()
    for key in keys.split(b"\0")[:-1]:
        name = key.decode()
        if name.startswith("filter."):
            prefix = name.rsplit(".", 1)[0]
            filters.add(key.split(b".", 1)[1].rsplit(b".", 1)[0])
            overrides[name] = ""
            overrides[prefix + ".required"] = "false"
        else:
            # If Git actually needs this driver, stop the simulated merge as a conflict.
            overrides[name] = "/usr/bin/false"
    env = environment()
    env["GIT_CONFIG_COUNT"] = str(len(overrides))
    for i, (key, value) in enumerate(overrides.items()):
        env[f"GIT_CONFIG_KEY_{i}"], env[f"GIT_CONFIG_VALUE_{i}"] = key, value
    return env, filters


def check_filters(path, changed, filters):
    if filters and changed:
        names = b"".join(name + b"\0" for _, name in changed)
        attrs = git(path, "check-attr", "-z", "--stdin", "filter", data=names).split(b"\0")
        if filters.intersection(attrs[2::3]):
            raise ValueError("改动文件使用自定义 Git 过滤器，无法安全预览，请手动检查和合入。")


@contextmanager
def candidate_view(link):
    """Stage in a private index and object database, including Git's own binary/ignore rules."""
    path = verify(link)
    if not re.fullmatch(r"(?:HEAD|[0-9a-f]{40}|[0-9a-f]{64})", link["base"]):
        raise ValueError("无效的方案起点。")
    with tempfile.TemporaryDirectory() as temp:
        index = Path(temp) / "index"
        objects = Path(temp) / "objects"
        objects.mkdir()
        # Copy rather than reset the index so explicitly staged ignored files count too.
        shutil.copyfile(Path(link["gitDir"]) / "index", index)
        env, filters = preview_environment(path)
        env.update(GIT_INDEX_FILE=str(index), GIT_OBJECT_DIRECTORY=str(objects),
                   GIT_ALTERNATE_OBJECT_DIRECTORIES=json.dumps(
                       str(Path(link["commonDir"]) / "objects"), ensure_ascii=False))
        if git(path, "ls-files", "-u", "-z", env=env):
            raise ValueError("方案仍有未解决的 Git 冲突。")
        git(path, "-c", "core.splitIndex=false", "add", "-A", env=env)
        tree = field(path, "write-tree", env=env)
        fields = git(path, *DIFF, "--name-status", "-z", link["base"], tree, "--", env=env).split(b"\0")[:-1]
        yield path, env, tree, list(zip(fields[::2], fields[1::2])), filters


def candidate_snapshot(link):
    """Full path list and tree ID for command-only verification, without an index handle."""
    with candidate_view(link) as (path, _, tree, changed, filters):
        check_filters(path, changed, filters)
        return tree, changed


def stats(link):
    with candidate_view(link) as (path, env, tree, changed, filters):
        check_filters(path, changed, filters)
        untracked = set(git(path, "ls-files", "--others", "--exclude-standard", "-z").split(b"\0"))
        rows = git(path, *DIFF, "--numstat", "-z", link["base"], tree, "--", env=env)
        added = removed = 0
        for row in rows.split(b"\0")[:-1]:
            plus, minus, _ = row.split(b"\t", 2)
            if plus != b"-":  # A binary change still counts as a file.
                added += int(plus)
                removed += int(minus)
        return {"changedFiles": len(changed), "addedLines": added, "removedLines": removed,
                "commits": int(field(path, "rev-list", "--count", link["base"] + "..HEAD")),
                "tree": tree, "files": [{"path": name.decode(), "status": "?" if name in untracked else status.decode()}
                                        for status, name in changed[:24]]}


def check_clean_target(repo, link, *, index_locked=False, env=None):
    current = inspect_repo(repo)
    if (current["commonDir"] != link["commonDir"]
            or field(repo, "rev-parse", "--absolute-git-dir") != link["commonDir"]
            or current["branch"] == "分离的 HEAD"
            or current["branch"] != link.get("repositoryBranch", current["branch"])):
        raise ValueError("主仓库已切换分支或目录，请恢复原分支后再合入。")
    if git(repo, "status", "--porcelain=v1", "-z", "--untracked-files=all", "--ignore-submodules=none", env=env):
        raise ValueError(DIRTY_MAIN)
    for directory in (Path(link["commonDir"]), Path(link["gitDir"])):
        own_lock = index_locked and directory == Path(link["commonDir"])
        if ((not own_lock and (directory / "index.lock").exists())
                or any((directory / marker).exists() for marker in
                       ("MERGE_HEAD", "CHERRY_PICK_HEAD", "REVERT_HEAD", "rebase-merge",
                        "rebase-apply", "sequencer", "BISECT_START"))):
            raise ValueError("仓库有尚未结束的 Git 操作，请先完成后再合入。")
    return current


def check_checkout(repo, head, tree, env):
    # read-tree can silently replace an ignored file. Check both file/directory
    # directions, including case and Unicode aliases on the Mac filesystem.
    def names(data):
        return {unicodedata.normalize("NFC", os.fsdecode(p)).casefold().rstrip("/")
                for p in data.split(b"\0") if p}

    # status can hide changes marked assume-unchanged or skip-worktree.
    if re.search(rb"(?:^|\0)[a-zS] ", git(repo, "ls-files", "-v", "-z")):
        raise ValueError("主仓库有跳过检查的文件，无法确认本地修改是否安全，请手动合入。")
    incoming = names(git(repo, *DIFF, "--name-only", "--diff-filter=A", "-z", head, tree, "--", env=env))
    if incoming:
        others = names(git(repo, "ls-files", "--others", "--directory", "-z"))
        if (incoming & others or any(str(parent) in others for p in incoming for parent in Path(p).parents)
                or any(str(parent) in incoming for p in others for parent in Path(p).parents)):
            raise ValueError("合入会覆盖主仓库中被忽略的文件，请先移走同名文件。")
    # Only refresh our private index. A clean file may have acquired a new mtime.
    git(repo, "update-index", "--refresh", env=env)
    git(repo, "read-tree", "--dry-run", "-m", "-u", head, tree, env=env)


def merge_tree(repo, target, winner, env=None):
    try:
        return field(repo, "merge-tree", "--write-tree", "--no-messages", target, winner, env=env).splitlines()[0]
    except ValueError as exc:
        raise ValueError("方案与主仓库存在合并冲突或无法自动合并，主仓库未改动。") from exc


def merge_plan(link, storage):
    path, repo = managed_checkout(link, storage)
    with candidate_view(link) as (_, env, tree, changed, filters):
        current = inspect_repo(repo)
        head, tip = current["base"], field(path, "rev-parse", "HEAD")
        snapshot = hashlib.sha256(json.dumps([current, link["path"], link["base"], tip, tree],
                                              sort_keys=True).encode())
        snapshot.update(git(path, "ls-files", "--stage", "-z"))
        result = {"canApply": False, "reason": "", "changedFiles": len(changed), "fastForward": False,
                  "targetBranch": current["branch"], "snapshot": snapshot.hexdigest(), "tree": tree}
        try:
            main_env, main_filters = preview_environment(repo)
            if current != check_clean_target(repo, link, env=main_env):
                raise ValueError(STALE_MERGE)
            if not changed:
                raise ValueError(NO_CHANGES)
            check_filters(path, changed, filters)
            check_filters(repo, changed, main_filters)
            main_env.update({k: env[k] for k in ("GIT_OBJECT_DIRECTORY", "GIT_ALTERNATE_OBJECT_DIRECTORIES")})
            if link["base"] == "HEAD" or any(field(repo, "merge-base", link["base"], ref) != link["base"]
                                             for ref in (head, tip)):
                raise ValueError("主仓库或方案已偏离原始起点，请手动检查分支。")
            result["fastForward"] = field(repo, "merge-base", head, tip) == head
            merged = tree
            if not result["fastForward"]:
                # The simulated commit and any conflict objects exist only until this check ends.
                winner = tip
                if tree != field(path, "rev-parse", tip + "^{tree}"):
                    winner = field(path, "-c", "user.name=Preview", "-c", "user.email=preview@localhost",
                                   "commit-tree", tree, "-p", tip, "-m", "preview", env=env)
                merged = merge_tree(repo, head, winner, main_env)
            if merged == field(repo, "rev-parse", head + "^{tree}"):
                raise ValueError("该方案已合入，主仓库没有新的文件改动。")
            main_index = Path(env["GIT_INDEX_FILE"]).with_name("main-index")
            shutil.copyfile(Path(link["commonDir"]) / "index", main_index)
            check_checkout(repo, head, merged, {**main_env, "GIT_INDEX_FILE": str(main_index)})
            snapshot.update(merged.encode())
            result["snapshot"] = snapshot.hexdigest()
            result["canApply"] = True
            return result, current, tip, merged
        except ValueError as exc:
            result["reason"] = str(exc)
            return result, current, tip, None


def file_stamp(path):
    """Compare the file itself across a move, including symlink text and in-place edits."""
    info = path.lstat()
    if stat.S_ISLNK(info.st_mode):
        content = os.readlink(path)
    elif stat.S_ISREG(info.st_mode):
        digest = hashlib.sha256()
        with os.fdopen(os.open(path, os.O_RDONLY | os.O_NOFOLLOW), "rb") as source:
            for chunk in iter(lambda: source.read(1024 * 1024), b""):
                digest.update(chunk)
        content = digest.digest()
    else:
        raise ValueError("不能自动更新子模块或非普通文件，请手动合入。")
    return info.st_dev, info.st_ino, info.st_mode, info.st_mtime_ns, content


def restore_file(backup, path, original_stamp):
    try:
        os.link(backup, path, follow_symlinks=False)
    except FileExistsError:
        # A new user edit already occupies this name. Never replace it on rollback.
        if file_stamp(backup) != original_stamp:
            recovery = Path(tempfile.mkdtemp(prefix="arena-recovery-", dir=backup.parent.parent)) / path.name
            backup.rename(recovery)
            raise ValueError(f"主仓库出现并发编辑，已保留两份修改。另一份在 {recovery}")


def unlink_published(path, stamp):
    try:
        if file_stamp(path) == stamp:
            path.unlink()
    except FileNotFoundError:
        pass


@contextmanager
def publish_checkout(repo, link, current, target):
    """Materialize changed files first. Git checkout can fail halfway through a smudge filter."""
    admin = Path(link["commonDir"])
    head = current["base"]
    fields = git(repo, *DIFF, "--name-status", "-z", head, target, "--").split(b"\0")[:-1]
    changed = list(zip(fields[::2], fields[1::2]))
    incoming = [name for status, name in changed if status != b"D"]
    index, lock = admin / "index", admin / "index.lock"
    # The temporary files share a filesystem with the index and normal checkout.
    # An unavailable hard link fails closed, including on existing ignored files.
    with tempfile.TemporaryDirectory(dir=admin, prefix="arena-") as temp:
        folder = Path(temp)
        checkout, proposed = folder / "new", folder / "index"
        checkout.mkdir()
        baseline = folder / "baseline"
        shutil.copyfile(index, baseline)
        shutil.copyfile(baseline, proposed)
        env = {**environment(), "GIT_INDEX_FILE": str(proposed)}
        git(repo, "update-index", "--refresh", env=env)
        git(repo, "-c", "core.splitIndex=false", "read-tree", "-m", head, target, env=env)
        if incoming:
            git(checkout, "checkout-index", "--stdin", "-z", data=b"".join(p + b"\0" for p in incoming),
                env={**env, "GIT_DIR": str(admin), "GIT_WORK_TREE": str(checkout)})
        os.link(proposed, lock)
        try:
            originals = {}
            for status, name in changed:
                if status != b"A":
                    path = repo / os.fsdecode(name)
                    if path.parent.resolve() != path.parent:
                        raise ValueError(STALE_MERGE)
                    originals[path] = file_stamp(path)
            if check_clean_target(repo, link, index_locked=True) != current:
                raise ValueError(STALE_MERGE)
            if index.read_bytes() != baseline.read_bytes():
                raise ValueError(STALE_MERGE)
            check_checkout(repo, head, target, {**env, "GIT_INDEX_FILE": str(baseline)})
            with ExitStack() as rollback:
                for i, (path, stamp) in enumerate(originals.items()):
                    backup = folder / str(i)
                    path.rename(backup)
                    rollback.callback(restore_file, backup, path, stamp)
                    if file_stamp(backup) != stamp:
                        raise ValueError(DIRTY_MAIN)
                for name in incoming:
                    relative = Path(os.fsdecode(name))
                    path, source = repo / relative, checkout / relative
                    for parent in reversed(relative.parents):
                        directory = repo / parent
                        if directory.is_symlink():
                            raise ValueError("目标目录指向符号链接，已停止合入。")
                        if not directory.exists():
                            directory.mkdir()
                            rollback.callback(directory.rmdir)
                    if path.is_dir() and not path.is_symlink():
                        path.rmdir()  # Only replace a directory if all its children were tracked and removed.
                        rollback.callback(path.mkdir)
                    stamp = file_stamp(source)
                    os.link(source, path, follow_symlinks=False)
                    rollback.callback(unlink_published, path, stamp)
                if (git(repo, *DIFF, "--name-only", "-z", "--ignore-submodules=none", target, "--", env=env)
                        or git(repo, "ls-files", "--others", "--exclude-standard", "-z", env=env)):
                    raise ValueError("合入文件与确认的内容不一致，已停止合入。")
                original = folder / "old-index"
                os.link(index, original)
                proposed.replace(index)
                rollback.callback(original.replace, index)
                yield
                rollback.pop_all()
        finally:
            lock.unlink()


def install_winner(repo, link, current, winner, target):
    """Lock the exact old and new refs before touching the checkout, even on fast-forward."""
    head = current["base"]
    with subprocess.Popen([*GIT, "update-ref", "-m", "合入胜出方案 " + link["branch"], "--stdin"],
                          cwd=repo, env=environment(), stdin=subprocess.PIPE, stdout=subprocess.PIPE,
                          stderr=subprocess.PIPE, text=True, encoding="utf-8", errors="replace") as refs:
        refs.stdin.write(f"start\nupdate HEAD {target} {head}\nverify refs/heads/{link['branch']} {winner}\nprepare\n")
        refs.stdin.flush()
        if refs.stdout.readline() != "start: ok\n" or refs.stdout.readline() != "prepare: ok\n":
            raise ValueError("无法锁定分支，主仓库未改动。\n" + refs.communicate()[1][:600])
        # Leaving the context without 'commit' makes Git abort this transaction.
        if check_clean_target(repo, link) != current:
            raise ValueError(STALE_MERGE)
        with publish_checkout(repo, link, current, target):
            try:
                stdout, stderr = refs.communicate("commit\n")
            except OSError:
                # A lost acknowledgement after commit must not reverse the checkout.
                if field(repo, "rev-parse", "HEAD") == target:
                    return
                raise
            if (refs.returncode or stdout != "commit: ok\n") and field(repo, "rev-parse", "HEAD") != target:
                raise ValueError("Git 未能更新主分支。\n" + stderr[:600])


def apply_winner(link, storage, message, losers, expected_snapshot):
    plan, current, tip, merged = merge_plan(link, storage)
    if not plan["canApply"]:
        raise ValueError(plan["reason"])
    if expected_snapshot is not None and expected_snapshot != plan["snapshot"]:
        raise ValueError(STALE_MERGE)
    if not isinstance(losers, list):
        raise ValueError("请明确指定要清理的工作树。")
    seen = {link["path"]}
    for other in losers:
        managed_checkout(other, storage)
        if (other["path"] in seen or any(other[k] != link[k] for k in ("base", "repository", "commonDir"))):
            raise ValueError("只能清理同一起点的其他方案。")
        seen.add(other["path"])

    path, repo = managed_checkout(link, storage)
    if field(path, "rev-parse", "HEAD") != tip or check_clean_target(repo, link) != current:
        raise ValueError(STALE_MERGE)
    if not plan["fastForward"]:
        check_identity(path, message)
    if field(path, "rev-parse", "HEAD^{tree}") != plan["tree"]:
        commit(link, message, expected_tree=plan["tree"])
    winner = field(path, "rev-parse", "HEAD")
    if field(path, "rev-parse", winner + "^{tree}") != plan["tree"] or files({**link, "base": "HEAD"}):
        raise ValueError(STALE_MERGE)
    target = winner
    if not plan["fastForward"]:
        head = current["base"]
        if merge_tree(repo, head, winner) != merged:
            raise ValueError(STALE_MERGE)
        target = field(repo, "commit-tree", merged, "-p", head, "-p", winner, "-m", message.strip())
    short = field(repo, "rev-parse", "--short", target)
    install_winner(repo, link, current, winner, target)

    # A failed opt-in cleanup must never be reported as a failed adoption.
    cleaned, warnings = [], []
    for other in losers:
        try:
            result = remove(other, storage)
            cleaned.append(other["path"])
            if not result["branchRemoved"]:
                warnings.append(result.get("warning", "已保留未合入的分支 " + other["branch"]))
        except (ValueError, OSError) as exc:
            warnings.append(other["branch"] + " 清理失败：" + str(exc))
    return {"commitHash": short, "changedFiles": plan["changedFiles"], "cleanedPaths": cleaned,
            "warnings": warnings}


def main(request):
    op = request["op"]
    if op == "deskSnapshot":
        return desk_snapshot(request["source"], request.get("link"))
    if op == "stats":
        return stats(request["link"])
    if op == "checkMerge":
        link = request["link"]
        return merge_plan(link, request.get("storage", Path(link["path"]).parent))[0]
    if op == "applyWinner":
        return apply_winner(request["link"], request["storage"], request["commitMessage"],
                            request.get("cleanupLosers", []), request.get("expectedSnapshot"))
    if op == "info":
        return inspect_repo(request["source"])
    if op == "create":
        return create(request["info"], request["storage"], request["names"])
    if op == "rollback":
        return rollback(request["links"], request["storage"])
    if op == "ordinary":
        info = inspect_repo(request["source"])
        root = info["repository"]
        return {**info, "path": root, "base": "HEAD", "gitDir": field(root, "rev-parse", "--absolute-git-dir")}
    if op == "remove":
        return remove(request["link"], request["storage"], request.get("deleteUnmergedBranch", False))
    if op == "summary":
        link = request["link"]
        path = verify(link)
        return {"count": int(field(path, "rev-list", "--count", link["base"] + "..HEAD")),
                "latest": field(path, "log", "-1", "--format=%h %s"),
                "changed": len(files({**link, "base": "HEAD"}))}
    if op == "commit":
        return commit(request["link"], request["message"])
    if op == "files":
        return files(request["link"])
    if op == "lines":
        return page(request["link"], request["file"], request.get("offset", 0))
    if op == "checkLine":
        return check_line(request["link"], request["file"], request["anchor"])
    if op == "checkReview":
        return stale_reviews(request["link"], request["reviews"])
    raise ValueError("未知的 Git 操作。")


if __name__ == "__main__":
    try:
        response = {"value": main(json.load(sys.stdin))}
    except (ValueError, OSError, KeyError, TypeError) as error:
        response = {"error": str(error)}
    print(json.dumps(response, ensure_ascii=True))
