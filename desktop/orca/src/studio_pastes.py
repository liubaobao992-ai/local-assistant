"""Bind NativeChat's managed text attachments to one approved local turn."""
from contextlib import closing, contextmanager
import os
from pathlib import Path
import re
import sqlite3
import stat
from urllib.parse import unquote, urlsplit

from studio_planning import reference_identity


MENTION = re.compile(r'''@"(?:\\"|[^"])*"|@'[^']*'|@[^\s]+''')
UUID = r"[a-fA-F0-9]{8}-(?:[a-fA-F0-9]{4}-){3}[a-fA-F0-9]{12}"
PASTE = re.compile(r"orca-paste-\d{13}-"+UUID+r"\.txt")
LIMIT = 256000
CHANGED = "粘贴的文本已变化或不属于本对话，请重新粘贴后再发送。"


@contextmanager
def _folder(database, chat, path):
    store = database.parent / "agent-session-attachments"
    upload = path.parent.name
    if (not chat or path.parent.parent != store or not re.fullmatch(UUID, upload)
            or not PASTE.fullmatch(path.name)):
        raise ValueError(CHANGED)
    # Ownership comes from the native session store, never from message text.
    with closing(sqlite3.connect(database.as_uri()+"?mode=ro", uri=True, timeout=2)) as db:
        if not db.execute("SELECT 1 FROM agent_session_attachment_claims "
                          "WHERE upload_id=? AND session_id=? LIMIT 1", (upload, chat)).fetchone():
            raise ValueError(CHANGED)
    flags = os.O_DIRECTORY | os.O_NOFOLLOW | os.O_RDONLY
    root = os.open(store, flags)
    try:
        directory = os.open(upload, flags, dir_fd=root)
        try:
            yield directory
        finally:
            os.close(directory)
    finally:
        os.close(root)


def _identity(path, info):
    if (not stat.S_ISREG(info.st_mode) or info.st_nlink != 1
            or info.st_uid != os.getuid() or not info.st_size):
        raise ValueError(CHANGED)
    return reference_identity(path, info)


def local_pastes(database, chat, blocks):
    """Return path-free message blocks and metadata. Never open text here."""
    store = database.parent / "agent-session-attachments"
    pastes = {}
    count = 0

    def replace(match):
        nonlocal count
        token = match[0][1:]
        if token.startswith('"'):
            token = token[1:-1].replace(r'\"','"')
        elif token.startswith("'"):
            token = token[1:-1]
        if not token.startswith(str(store)+"/"):
            return match[0]
        path = Path(token)
        if str(path) != token:
            raise ValueError(CHANGED)
        if path not in pastes:
            if len(pastes) >= 20:
                raise ValueError("一次最多引用 20 个文件。")
            with _folder(database, chat, path) as folder:
                info = os.stat(path.name, dir_fd=folder, follow_symlinks=False)
                pastes[path] = _identity(path, info)
                count += info.st_size
                if count > LIMIT:
                    raise ValueError("粘贴的文本合计超过 256 KB，请分开发送。")
        return "[粘贴的文本 "+str(list(pastes).index(path)+1)+"]"

    try:
        clean = []
        for block in blocks:
            if block.get("type") == "text" and "agent-session-attachments/" in block["text"]:
                block = dict(block, text=MENTION.sub(replace, block["text"]))
            clean.append(block)
        # If the project contains the app store, NativeChat can send the
        # associated file link as well. Never consume a second, unbound link.
        result = []
        for block in clean:
            if block.get("type") == "resource_link":
                uri = urlsplit(block.get("uri",""))
                path = Path(unquote(uri.path))
                if path.is_relative_to(store):
                    if uri.scheme != "file" or uri.netloc not in ("", "localhost") or path not in pastes:
                        raise ValueError(CHANGED)
                    continue
            result.append(block)
        return result, pastes
    except (OSError, sqlite3.Error):
        raise ValueError(CHANGED) from None


def read_pastes(database, chat, pastes):
    """Only after permission. Check the opened inode before and after reading."""
    result = []
    remaining = LIMIT
    for path, expected in pastes.items():
        try:
            with _folder(database, chat, path) as folder:
                flags = os.O_NOFOLLOW | os.O_NONBLOCK | os.O_RDONLY
                with os.fdopen(os.open(path.name, flags, dir_fd=folder), "rb") as stream:
                    before = os.fstat(stream.fileno())
                    if before.st_size > remaining or _identity(path, before) != expected:
                        raise ValueError(CHANGED)
                    data = stream.read(before.st_size + 1)
                    if len(data) != before.st_size or _identity(path, os.fstat(stream.fileno())) != expected:
                        raise ValueError(CHANGED)
                    remaining -= len(data)
                    result.append(data.decode("utf-8"))
        except (OSError, sqlite3.Error, UnicodeError):
            raise ValueError(CHANGED) from None
    return result
