"""Read-only recall from the desktop's conversations.json, via a disposable local index."""

import base64
from contextlib import closing
import hashlib
import json
import os
from pathlib import Path
import re
import sqlite3
import stat
import time


_SWIFT_EPOCH = 978307200  # JSONEncoder's default Date is seconds from 2001-01-01 UTC.
_HAN = re.compile(r"[\u3400-\u9fff\uf900-\ufaff\U00020000-\U000323af]")
_BLOB = re.compile(r"(?:data:[^\s,]*;base64,|base64[:,]\s*)(?:[a-z0-9+/_-]{64,76}\r?\n)*[a-z0-9+/_=-]+"
                   r"|(?:[a-z0-9+/]{64,76}\r?\n){3,}(?:[a-z0-9+/]{1,76}={0,2}(?=\r?\n|$))?"
                   r"|[a-z0-9+/_-]{256,}={0,2}", re.I | re.ASCII)
_META = ("session_id", "title", "workspace", "kind", "turn_count", "last_completed_at", "is_arena")
_SCHEMA = """
CREATE TABLE IF NOT EXISTS archive_state (
    id INTEGER PRIMARY KEY, mtime_ns INTEGER NOT NULL, size INTEGER NOT NULL, fts INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS sessions (
    session_id TEXT PRIMARY KEY COLLATE NOCASE, title TEXT NOT NULL, workspace TEXT NOT NULL,
    kind TEXT NOT NULL, local_only INTEGER NOT NULL, is_arena INTEGER NOT NULL,
    turn_count INTEGER NOT NULL, last_completed_at REAL, digest TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS turns (
    id INTEGER PRIMARY KEY, session_id TEXT NOT NULL REFERENCES sessions ON DELETE CASCADE,
    turn_index INTEGER NOT NULL, turn_id TEXT NOT NULL, question TEXT NOT NULL, answer TEXT NOT NULL,
    started_at REAL, finished_at REAL, is_routine INTEGER NOT NULL, UNIQUE(session_id, turn_index)
);
"""


def _connect(directory):
    directory.mkdir(mode=0o700, parents=True, exist_ok=True)
    path = directory / "session_index.sqlite3"
    if directory.is_symlink() or any(Path(str(path) + suffix).is_symlink()
                                     for suffix in ("-journal", "-wal", "-shm")):
        raise OSError("索引目录或文件不能是符号链接")
    # SQLite inherits the database permissions when it creates the WAL and SHM.
    try:
        fd = os.open(path, os.O_RDWR | os.O_CREAT | os.O_EXCL | os.O_NOFOLLOW, 0o600)
    except FileExistsError:
        # Closing another descriptor to a live SQLite file can drop POSIX locks
        # held by a different connection in this process.
        info = path.lstat()
        if not stat.S_ISREG(info.st_mode) or info.st_nlink != 1:
            raise OSError("索引文件类型不正确")
        if stat.S_IMODE(info.st_mode) != 0o600:
            path.chmod(0o600)
    else:
        os.close(fd)
    return sqlite3.connect(path, timeout=3.0)


def _has_fts5(db):
    return bool(db.execute("SELECT 1 FROM pragma_module_list WHERE name='fts5'").fetchone())


def _setup(db):
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA busy_timeout=3000")
    # Two freshly started bridges can contend when switching a new database
    # to WAL. This lock upgrade may bypass SQLite's normal busy handler.
    deadline = time.monotonic() + 3
    while True:
        try:
            db.execute("PRAGMA journal_mode=WAL").fetchone()
            break
        except sqlite3.OperationalError as exc:
            if "locked" not in str(exc) or time.monotonic() >= deadline:
                raise
            time.sleep(0.02)
    db.execute("PRAGMA synchronous=NORMAL")
    db.execute("PRAGMA foreign_keys=ON")
    db.executescript(_SCHEMA)
    if not _has_fts5(db):
        return False
    db.execute("CREATE VIRTUAL TABLE IF NOT EXISTS turns_fts USING fts5(question, answer, tokenize='unicode61')")
    return True


def _without_blob(match):
    token = match[0]
    # A long English identifier can also consist entirely of base64 characters.
    # Keep it unless a bounded sample actually decodes to readable text. Marked,
    # wrapped or mixed binary payloads need no speculative decoding.
    if not token.isalpha():
        return " "
    sample = token[:min(len(token) // 4 * 4, 1024)]
    try:
        decoded = base64.b64decode(sample).decode("utf-8")
    except UnicodeDecodeError:
        return token
    return " " if all(ch.isprintable() or ch.isspace() for ch in decoded) else token


def _text(value):
    return _BLOB.sub(_without_blob, value).strip() if isinstance(value, str) else ""


def _tokens(value):
    # unicode61 otherwise treats a whole Chinese sentence as a single term.
    # Use the same character boundaries in the index and in quoted MATCH phrases.
    return _HAN.sub(r" \g<0> ", value)


def _date(value):
    if type(value) in (int, float):
        return value + _SWIFT_EPOCH
    return None


def _hidden(record):
    return (record.get("privateSession") or record.get("memoryOnly")
            or record.get("arenaParentID") is not None or record.get("arenaContender")
            or record.get("parentSessionID") is not None or record.get("parentChatID") is not None
            or record.get("isInternal") or record.get("internalSession") or record.get("isInternalSession")
            or record.get("source") in ("subagent", "kanban", "tool", "internal", "arenaContender"))


def _turns(chat):
    for index, turn in enumerate(chat["turns"]):
        # Correspondence is scoped to its two participants, never a searchable user turn.
        if turn.get("state") == "working" or _hidden(turn) or turn.get("isDirectLetter"):
            continue
        question = _text(turn.get("question"))
        replies = [_text(reply.get("text")) for reply in turn.get("replies") or []]
        answer = "\n".join(filter(None, replies)) or _text(turn.get("answer"))
        started = _date(turn.get("startedAt"))
        finished = _date(turn.get("finishedAt")) or started or _date(chat.get("createdAt"))
        yield (chat["id"], index, turn["id"], question, answer, started, finished, turn.get("routineID") is not None)


def _group_local(chat):
    return bool(((chat.get("group") or {}).get("rules") or {}).get("localOnly"))


def _session(chat, local_groups, turns):
    group = chat.get("group")
    contact = chat.get("contact") or {}
    member = contact.get("member") or {}
    # Match Chat.localOnly and Workspace's migration of contacts from older archives.
    inherited = member.get("agentID") is None and (
        contact.get("sourceLocalOnly") or str(contact.get("groupID") or "").casefold() in local_groups)
    local = bool(chat.get("directLocalOnly") or _group_local(chat) or inherited)
    first = chat["turns"][0] if chat["turns"] else {}
    topic = " ".join(turns[0][3].split())[:48] if turns else ""
    title = (_text(chat.get("customTitle")) or _text(chat.get("title")) or _text((group or {}).get("title")) or _text(member.get("name"))
             or topic or "新的私聊")
    last = max((row[6] for row in turns if row[6] is not None), default=None)
    return (chat["id"], title, os.path.normpath(chat["workspace"]), "group" if group is not None else "direct",
            local, first.get("arena") is not None, len(turns), last)


def _stamp(path):
    try:
        info = path.lstat()
    except FileNotFoundError:
        return (0, -1)
    if not stat.S_ISREG(info.st_mode):
        raise OSError("会话归档必须是普通文件")
    return info.st_mtime_ns, info.st_size


def _sync(db, archive, policy, stamps, fts, rebuild):
    # An older archive can still contain turns for a workspace which Swift
    # has since switched to memory-only. Omit those rows even for local reads.
    volatile = set()
    if stamps[1][1] >= 0:
        mapping = json.loads(policy.read_bytes())
        if not isinstance(mapping, dict):
            raise ValueError("临时工作区配置无效")
        volatile = {p for name in mapping for p in (os.path.normpath(name), os.path.realpath(name))}
    if stamps[0][1] < 0:
        chats = []
    else:
        with archive.open("rb") as stream:
            data = json.load(stream)
        if data.get("version", 1) != 1 or not isinstance(data.get("chats"), list):
            raise ValueError("会话归档格式无法识别")
        chats = data["chats"]
    local_groups = {c["id"].casefold() for c in chats if _group_local(c)}
    previous = dict(db.execute("SELECT session_id, digest FROM sessions"))
    if rebuild and fts:
        db.execute("DELETE FROM turns_fts")

    def remove(session_id):
        if fts and not rebuild:
            db.execute("DELETE FROM turns_fts WHERE rowid IN (SELECT id FROM turns WHERE session_id=?)", (session_id,))
        db.execute("DELETE FROM sessions WHERE session_id=?", (session_id,))

    updated = 0
    for chat in chats:
        if _hidden(chat) or (volatile and (os.path.normpath(chat["workspace"]) in volatile
                                          or os.path.realpath(chat["workspace"]) in volatile)):
            continue
        turns = list(_turns(chat))
        session = _session(chat, local_groups, turns)
        digest = hashlib.sha256(json.dumps([session, turns], ensure_ascii=False).encode()).hexdigest()
        old = previous.pop(chat["id"], None)
        if old == digest and not rebuild:
            continue
        if old:
            remove(chat["id"])
        db.execute("INSERT INTO sessions VALUES(?,?,?,?,?,?,?,?,?)", (*session, digest))
        for turn in turns:
            cursor = db.execute("INSERT INTO turns VALUES(NULL,?,?,?,?,?,?,?,?)", turn)
            if fts:
                db.execute("INSERT INTO turns_fts(rowid,question,answer) VALUES(?,?,?)",
                           (cursor.lastrowid, _tokens(turn[3]), _tokens(turn[4])))
        updated += 1
    for session_id in previous:
        remove(session_id)
    db.executemany("INSERT OR REPLACE INTO archive_state VALUES(?,?,?,?)",
                   [(i, *stamp, fts) for i, stamp in enumerate(stamps, 1)])
    return {"updated": updated, "deleted": len(previous), "fts5": fts}


def _index(support_dir, read=None):
    root = Path(support_dir)
    archive, policy = root / "conversations.json", root / "memory-only-workspaces.json"
    def snapshot():
        return _stamp(archive), _stamp(policy)

    def stale(db, stamps, fts):
        rows = db.execute("SELECT mtime_ns, size, fts FROM archive_state ORDER BY id").fetchall()
        changed = [tuple(row) for row in rows] != [(*stamp, fts) for stamp in stamps]
        return changed, not rows or rows[0]["fts"] != fts

    with closing(_connect(root)) as db:
        fts = _setup(db)
        for _ in range(3):
            with db:
                db.execute("BEGIN")
                stamps = snapshot()
                report = {"updated": 0, "deleted": 0, "fts5": fts}
                if stale(db, stamps, fts)[0]:
                    # Serialize changed snapshots across bridge workers. Another worker
                    # may already have caught up while we waited for the writer lock.
                    db.rollback()
                    db.execute("BEGIN IMMEDIATE")
                    stamps = snapshot()
                    changed, rebuild = stale(db, stamps, fts)
                    if changed:
                        report = _sync(db, archive, policy, stamps, fts, rebuild)
                result = read(db, fts) if read else report
                # Swift replaces the archive atomically, including local-only changes.
                if snapshot() == stamps:
                    return result
                db.rollback()
    raise OSError("会话归档正在更新，请稍后重试")


def sync_from_archive(support_dir):
    """Synchronize the derived index, returning update counts. Never write the archive."""
    return _index(support_dir)


def _clip(text, limit):
    return text if len(text) <= limit else text[:limit - 1] + "…"


def _snippet(row, words):
    text = (row["question"] + "\n" + row["answer"]).strip()
    lower = text.lower()
    found = [lower.find(word.lower()) for word in words]
    start = max(0, min((i for i in found if i >= 0), default=0) - 90)
    return ("…" if start else "") + _clip(text[start:], 320)


def _meta(row):
    return {**{key: row[key] for key in _META}, "is_arena": bool(row["is_arena"]),
            "local_only": bool(row["local_only"])}


def _detail(row):
    question, answer = row["question"], row["answer"]
    limit = max(1000, 2000 - len(answer))
    question = _clip(question, limit)
    return {"turn_index": row["turn_index"], "turn_id": row["turn_id"], "started_at": row["started_at"],
            "is_routine": bool(row["is_routine"]), "question": question, "answer": _clip(answer, 2000 - len(question))}


def _discover(db, fts, where, params, words):
    join, score = "", "0"
    if not words:
        where += " AND t.is_routine=0"
    elif fts and all(re.search(r"[^\W_]", term) for term in words):
        params["match"] = " AND ".join('"' + _tokens(term).replace('"', '""') + '"' for term in words)
        join = "JOIN turns_fts ON turns_fts.rowid=t.id"
        score = "turns_fts.rank"  # FTS5's default BM25, smaller is better.
        where += " AND turns_fts MATCH :match"
    else:
        for i, word in enumerate(words):
            params[f"word{i}"] = "%" + re.sub(r"([!%_])", r"!\1", word) + "%"
            where += f" AND (t.question LIKE :word{i} ESCAPE '!' OR t.answer LIKE :word{i} ESCAPE '!')"
        terms = {word.casefold() for word in words}

        def like_rank(question, answer):
            # LIKE already requires every term. Prefer repeated matches, then
            # earlier mentions in shorter turns. As with BM25 lower wins.
            text = (question + "\n" + answer).casefold()
            hits = sum(text.count(term) for term in terms)
            first = min(text.find(term) for term in terms)
            return -hits - 1.0 / (1 + first + len(text))

        db.create_function("like_rank", 2, like_rank, deterministic=True)
        score = "like_rank(t.question, t.answer)"
    # De-duplicate and demote scheduled runs *before* applying the global limit.
    rows = db.execute(f"""
        WITH hits AS (
            SELECT t.id, t.is_routine, t.finished_at, {score} AS score,
                   row_number() OVER (PARTITION BY t.session_id
                       ORDER BY t.is_routine, {score}, t.finished_at DESC, t.turn_index DESC) AS position
            FROM sessions s JOIN turns t ON t.session_id=s.session_id {join}
            WHERE {where}
        )
        SELECT s.*, t.* FROM hits h JOIN turns t ON t.id=h.id JOIN sessions s ON s.session_id=t.session_id
        WHERE h.position=1 ORDER BY h.is_routine, h.score, h.finished_at DESC, s.session_id LIMIT :limit
    """, {**params, "limit": 5 if words else 10})
    return {"ok": True, "mode": "DISCOVERY" if words else "BROWSE",
            "results": [{**_meta(row), "turn_index": row["turn_index"], "is_routine": bool(row["is_routine"]),
                         "snippet": _snippet(row, words)} for row in rows]}


def _read(db, where, params, sid, anchor):
    mode = "READ" if anchor is None else "SCROLL"
    if anchor is None:
        selection = "position <= 2 OR position > total - 2"
    else:
        selection = "turn_index BETWEEN :anchor - 2 AND :anchor + 2"
    rows = db.execute(f"""
        WITH visible AS (
            SELECT t.id, t.turn_index, row_number() OVER (ORDER BY t.turn_index) AS position,
                   count(*) OVER () AS total
            FROM sessions s JOIN turns t ON t.session_id=s.session_id
            WHERE {where} AND s.session_id=:sid
        )
        SELECT s.*, t.* FROM turns t JOIN sessions s ON s.session_id=t.session_id
        WHERE t.id IN (SELECT id FROM visible WHERE {selection}) ORDER BY t.turn_index
    """, {**params, "sid": sid, "anchor": anchor}).fetchall()
    if not rows or (anchor is not None and not any(row["turn_index"] == anchor for row in rows)):
        return {"ok": False, "mode": mode, "code": "not_found", "error": "未找到可读取的会话或轮次"}
    return {"ok": True, "mode": mode, "session": _meta(rows[0]), "turns": [_detail(row) for row in rows]}


def session_search(support_dir, args, *, workspace="", current_chat_id="", allow_cloud=True):
    """Only a trusted caller explicitly passing False may recall local-only chats."""
    if not isinstance(args, dict) or any(not isinstance(args.get(k, ""), str) for k in ("query", "session_id", "since")):
        return {"ok": False, "code": "invalid_arguments", "error": "query、session_id 和 since 需为字符串"}
    words = args.get("query", "").split()
    sid, anchor = args.get("session_id", ""), args.get("around_turn")
    if ((sid and words) or len(words) > 64 or
            (anchor is not None and (not sid or type(anchor) is not int or not 0 <= anchor < 2**63))):
        return {"ok": False, "code": "invalid_arguments",
                "error": "请用最多 64 个关键词搜索，或提供 session_id 和可选的非负整数 around_turn"}
    where, params = "s.session_id<>:current", {"current": str(current_chat_id or "")}
    if allow_cloud is not False:
        where += " AND s.local_only=0"
    if args.get("workspace_only"):
        if not workspace:
            return {"ok": False, "code": "invalid_arguments", "error": "缺少当前工作区"}
        where += " AND s.workspace=:workspace"
        params["workspace"] = os.path.normpath(workspace)
    if args.get("since"):
        match = re.fullmatch(r"([1-9]\d{0,5})\s*([hdw])", args["since"].strip().lower())
        if not match:
            return {"ok": False, "code": "invalid_arguments", "error": "since 可填写 24h、7d 或 2w"}
        where += " AND t.finished_at>=:since"
        params["since"] = time.time() - int(match[1]) * {"h": 3600, "d": 86400, "w": 604800}[match[2]]

    def search(db, fts):
        if sid:
            return _read(db, where, params, sid, anchor)
        return _discover(db, fts, where, params, words)

    try:
        return _index(support_dir, search)
    except (OSError, sqlite3.Error, TypeError, KeyError, AttributeError, ValueError, OverflowError):
        # A malformed or unavailable snapshot must never fall back to stale private data.
        return {"ok": False, "code": "archive_unavailable", "error": "无法读取当前会话归档或同步本地索引"}
