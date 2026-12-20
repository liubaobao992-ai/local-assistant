"""Exercise session recall only against synthetic desktop archives in a temporary directory."""

import base64
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing
import json
import os
from pathlib import Path
import sqlite3
import stat
import tempfile
from threading import Barrier
import time
import unittest
from unittest.mock import patch
import uuid

import hermes_state_store as store


def turn(question="marker", answer="完成", hours=1, **fields):
    # Foundation.Date, not Unix time, as written by Workspace.save().
    finished = time.time() - 978307200 - hours * 3600
    return {"id": str(uuid.uuid4()).upper(), "question": question, "answer": answer,
            "steps": [], "state": "complete", "startedAt": finished - 10, "finishedAt": finished, **fields}


def chat(sid, *turns, **fields):
    return {"id": sid, "workspace": "/work", "turns": list(turns or [turn()]), "draft": "", **fields}


class SessionSearchTests(unittest.TestCase):
    def setUp(self):
        directory = tempfile.TemporaryDirectory()
        self.addCleanup(directory.cleanup)
        self.root = Path(directory.name)
        self.archive = self.root / "conversations.json"
        self.db = self.root / "session_index.sqlite3"

    def save(self, *chats):
        temp = self.root / "staged"
        temp.write_text(json.dumps({"version": 1, "chats": chats}, ensure_ascii=False))
        os.replace(temp, self.archive)

    def search(self, *, cloud=True, **args):
        return store.session_search(self.root, args, workspace="/work", current_chat_id="current", allow_cloud=cloud)

    def ids(self, **args):
        result = self.search(**args)
        self.assertTrue(result["ok"], result)
        return [row["session_id"] for row in result["results"]]

    def test_letters_do_not_enter_general_recall(self):
        self.save(chat("mail", turn("privateletter", isDirectLetter=True),
                       turn("stoppedletter", isDirectLetter=True, state="stopped"), turn("publicnote")))
        self.assertEqual(self.ids(query="privateletter"), [])
        self.assertEqual(self.ids(query="stoppedletter"), [])
        self.assertEqual(self.ids(query="publicnote"), ["mail"])

    def test_read_only_secure_index_and_lazy_sync(self):
        self.save(chat("one"), chat("two"))
        original = self.archive.read_bytes(), self.archive.stat().st_mtime_ns
        self.assertEqual(store.sync_from_archive(self.root)["updated"], 2)
        self.assertEqual(stat.S_IMODE(self.db.stat().st_mode), 0o600)
        with closing(store._connect(self.root)) as db:
            fts = store._setup(db)
            for pragma, expected in (("journal_mode", "wal"), ("synchronous", 1), ("busy_timeout", 3000)):
                self.assertEqual(db.execute(f"PRAGMA {pragma}").fetchone()[0], expected)
            if fts:
                self.assertIn("unicode61", db.execute("SELECT sql FROM sqlite_master WHERE name='turns_fts'").fetchone()[0])
            for suffix in ("-shm", "-wal"):
                self.assertEqual(stat.S_IMODE(Path(str(self.db) + suffix).stat().st_mode), 0o600)
        with patch("hermes_state_store.json.load", side_effect=AssertionError("unchanged archive re-opened")):
            self.assertCountEqual(self.ids(query="marker"), ["one", "two"])
        self.assertEqual(original, (self.archive.read_bytes(), self.archive.stat().st_mtime_ns))

    def test_concurrent_first_open(self):
        self.save(chat("test"))
        gate = Barrier(6)

        def sync(_):
            gate.wait(timeout=5)
            return store.sync_from_archive(self.root)["updated"]

        with ThreadPoolExecutor(max_workers=6) as pool:
            self.assertEqual(sum(pool.map(sync, range(6))), 1)
        self.assertEqual(self.ids(query="marker"), ["test"])

    def test_changed_deleted_and_draft_only(self):
        keep, update, remove = chat("keep"), chat("update", turn("before")), chat("remove", turn("deleted"))
        self.save(keep, update, remove)
        self.assertEqual(self.ids(query="before"), ["update"])
        with closing(sqlite3.connect(self.db)) as db:
            db.execute("""CREATE TRIGGER forbid_rewrite BEFORE DELETE ON turns WHEN old.session_id='keep'
                          BEGIN SELECT RAISE(ABORT,'unchanged turn deleted'); END""")
        keep["draft"] = "unpublished"
        update["turns"][0]["question"] = "after"
        self.save(keep, update)
        report = store.sync_from_archive(self.root)
        self.assertEqual((report["updated"], report["deleted"]), (1, 1))
        self.assertEqual(self.ids(query="after"), ["update"])
        for word in ("before", "deleted", "unpublished"):
            self.assertEqual(self.ids(query=word), [])
        self.assertFalse(self.search(session_id="remove")["ok"])

    def test_invalid_or_deleted_archive_cannot_replay_stale_data(self):
        self.save(chat("test"))
        self.assertEqual(self.ids(), ["test"])
        self.archive.write_text('{"chats": [')
        self.assertEqual(self.search(query="marker")["code"], "archive_unavailable")
        self.archive.unlink()
        self.assertEqual(self.ids(), [])
        self.assertFalse(self.archive.exists())

    def test_reject_redirects(self):
        self.save(chat("test"))
        self.db.symlink_to(self.archive)
        original = self.archive.read_bytes()
        self.assertFalse(self.search()["ok"])
        self.assertEqual(original, self.archive.read_bytes())
        self.db.unlink()
        self.archive.rename(self.root / "other")
        self.archive.symlink_to(self.root / "other")
        self.assertFalse(self.search()["ok"])

    def test_chinese_substring_multi_term_and_sanitized_group_replies(self):
        blob = "dG9rZW4xMjM0" * 40
        wrapped = ("QUJD" * 19 + "\n") * 4 + "ZW5k"
        item = turn("请问如何在本机设置通知？data:image/png;base64,YWJjZA==", "",
                    replies=[{"text": "先查看系统设置"}, {"text": f"然后启用 Banner {blob}\n{wrapped}"}],
                    steps=[{"detail": "stepdata"}], sourceFiles=[{"path": "attachment"}])
        self.save(chat("team", item, group={"title": "协作组"}), chat("other", turn("本机设置通知")))
        result = self.search(query="设置通知   banner")
        self.assertEqual(result["mode"], "DISCOVERY")
        self.assertEqual(len(result["results"]), 1)
        row = result["results"][0]
        self.assertEqual((row["session_id"], row["kind"], row["title"]), ("team", "group", "协作组"))
        self.assertIn("设置通知", row["snippet"])
        self.assertIn("先查看系统设置\n然后启用 Banner", row["snippet"])
        self.assertEqual(self.ids(query="查看系"), ["team"])
        for word in ("stepdata", "attachment", blob, "YWJjZA", "base64", "QUJD", "ZW5k"):
            self.assertNotIn(word, row["snippet"])
            self.assertEqual(self.ids(query=word), [])

    def test_discovery_deduplicates_before_limit_and_demotes_every_routine(self):
        auto = [chat(f"job{i}", turn("marker " * 30, routineID=str(i))) for i in range(8)]
        mixed = chat("mixed", turn("marker"), turn("marker " * 50, routineID="job"))
        self.save(*auto, mixed, chat("many", *(turn() for _ in range(20))), chat("CURRENT"), chat("third"))
        rows = self.search(query="marker")["results"]
        self.assertEqual(len(rows), 5)
        self.assertEqual(len({r["session_id"] for r in rows}), 5)
        self.assertCountEqual([r["session_id"] for r in rows[:3]], ["mixed", "many", "third"])
        self.assertEqual([r["is_routine"] for r in rows], [False, False, False, True, True])
        self.assertEqual(next(r["turn_index"] for r in rows if r["session_id"] == "mixed"), 0)

    def test_long_english_text_survives_without_base64_noise(self):
        identifier = "EnglishProjectDocumentation" * 24
        payload = base64.b64encode(b"ABC" * 128).decode()
        binary = base64.urlsafe_b64encode(bytes(range(256)) * 3).decode()
        content = [identifier, "X" * 2560, "Opening line " * 220]
        self.save(chat("long", *(turn("English", text) for text in content)),
                  chat("encoded", turn("payload", f"{payload}\n{binary}\ndata:image/png;base64,{'A' * 400}")))
        with patch.object(store, "_has_fts5", return_value=False):
            self.assertEqual(self.ids(query="ProjectDocumentation"), ["long"])
            self.assertEqual(self.ids(query=payload[:64]), [])
            self.assertEqual(self.ids(query=binary[:64]), [])
        with closing(sqlite3.connect(self.db)) as db:
            rows = db.execute("SELECT answer FROM turns WHERE session_id='long' ORDER BY turn_index")
            self.assertEqual([r[0] for r in rows], [s.strip() for s in content])
        self.assertEqual(self.search(session_id="encoded")["turns"][0]["answer"], "")
        long = self.search(session_id="long")["turns"][1]["answer"]
        self.assertTrue(long.startswith("X" * 1000) and long.endswith("…"))

    def test_bm25_and_snippet_position(self):
        self.save(chat("weak", turn("正文" * 300 + " 目标词", hours=1)),
                  chat("strong", turn("目标词 目标词 目标词", hours=10)))
        if not store.sync_from_archive(self.root)["fts5"]:
            self.skipTest("This sqlite3 build has no FTS5")
        rows = self.search(query="目标词")["results"]
        self.assertEqual([r["session_id"] for r in rows], ["strong", "weak"])
        self.assertIn("目标词", rows[1]["snippet"])
        self.assertLess(len(rows[1]["snippet"]), 400)

    def test_fts_disabled_escaped_like_and_restoration(self):
        self.save(chat("one", turn("使用率达到 50%_! 触发告警")),
                  chat("two", turn("使用率达到 5000! 触发告警")),
                  chat("three", turn("使用率达到 50%_! 触发告警"), directLocalOnly=True))
        with patch.object(store, "_has_fts5", return_value=False):
            self.assertEqual(self.ids(query="达到 50%_! 告警"), ["one"])
            self.assertEqual(self.ids(query="%"), ["one"])
            self.assertCountEqual(self.ids(query="触发"), ["one", "two"])
            self.assertEqual(self.ids(query="' OR 1=1 --"), [])
        self.assertCountEqual(self.ids(query="发告"), ["one", "two"])

    def test_like_relevance_precedes_recency_but_not_interaction(self):
        self.save(chat("auto", turn("持久化 Note " * 100, hours=0, routineID="job")),
                  chat("recent", turn("近期无关文字" * 60 + "持久化 Note", hours=1)),
                  chat("focused", turn("持久化", "note", hours=12)),
                  chat("repeated", turn("持久化 note note", hours=48), turn("持久化 Note", hours=1)),
                  chat("private", turn("持久化 Note " * 200), directLocalOnly=True))
        with patch.object(store, "_has_fts5", return_value=False):
            rows = self.search(query="持久化 NOTE")["results"]
        self.assertEqual([r["session_id"] for r in rows], ["repeated", "focused", "recent", "auto"])
        self.assertEqual(rows[0]["turn_index"], 0)

    def test_host_gets_local_only_flag_in_all_modes(self):
        self.save(chat("chat1", directLocalOnly=True), chat("chat2"))
        for args in ({}, {"query": "marker"}):
            rows = self.search(cloud=False, **args)["results"]
            self.assertEqual(len(rows), 2)
            for row in rows:
                self.assertIs(row["local_only"], row["session_id"] == "chat1")
        for sid in ("chat1", "chat2"):
            for args in ({}, {"around_turn": 0}):
                row = self.search(cloud=False, session_id=sid, **args)["session"]
                self.assertIs(row["local_only"], sid == "chat1")

    def test_read_bookends_scroll_and_per_turn_cap(self):
        turns = [turn(f"问{i}" * 1200, "答" * 2001) for i in range(9)]
        self.save(chat("book", *turns, customTitle="阅读测试"))
        result = self.search(session_id="book")
        self.assertEqual((result["mode"], result["session"]["turn_count"], result["session"]["title"]),
                         ("READ", 9, "阅读测试"))
        self.assertEqual([r["turn_index"] for r in result["turns"]], [0, 1, 7, 8])
        for anchor, indices in ((4, [2, 3, 4, 5, 6]), (0, [0, 1, 2]), (8, [6, 7, 8])):
            result = self.search(session_id="book", around_turn=anchor)
            self.assertEqual(result["mode"], "SCROLL")
            self.assertEqual([r["turn_index"] for r in result["turns"]], indices)
            for row in result["turns"]:
                self.assertEqual(row["turn_id"], turns[row["turn_index"]]["id"])
                self.assertLessEqual(len(row["question"]) + len(row["answer"]), 2000)
                self.assertIn("答", row["answer"])
        self.assertFalse(self.search(session_id="book", around_turn=9)["ok"])

    def test_browse_only_interactions_and_real_dates(self):
        chats = [chat(str(i), turn(hours=i)) for i in range(13)]
        self.save(chat("auto", turn(hours=0, routineID="scheduled")), chat("current"), *chats)
        result = self.search()
        self.assertEqual(result["mode"], "BROWSE")
        self.assertEqual([r["session_id"] for r in result["results"]], [str(i) for i in range(10)])
        self.assertAlmostEqual(result["results"][0]["last_completed_at"], time.time(), delta=5)

    def test_time_filter_and_workspace_for_all_modes(self):
        self.save(chat("today", turn(hours=23)), chat("week", turn(hours=150)), chat("older", turn(hours=300)),
                  chat("other", workspace="/work/sibling"), chat("old", turn(hours=400)))
        for since, expected in (("24h", ["today"]), ("7d", ["today", "week"]), ("2w", ["today", "week", "older"])):
            self.assertEqual(self.ids(workspace_only=True, since=since), expected)
            self.assertEqual(self.ids(query="marker", workspace_only=True, since=since), expected)
        for sid in ("other", "week"):
            self.assertFalse(self.search(session_id=sid, workspace_only=True, since="24h")["ok"])
            self.assertFalse(self.search(session_id=sid, around_turn=0, workspace_only=True, since="24h")["ok"])
        for arguments in ({"around_turn": 0}, {"session_id": "week", "around_turn": -1},
                          {"since": "abc"}, {"query": None}):
            self.assertEqual(self.search(**arguments)["code"], "invalid_arguments")

    def test_all_modes_enforce_cloud_filter_and_inherited_local_settings(self):
        private = [chat("private", directLocalOnly=True), chat("team", group={"rules": {"localOnly": True}}),
                   chat("legacy", contact={"groupID": "TEAM", "member": {"name": "甲"}}),
                   chat("member", contact={"sourceLocalOnly": True, "member": {"name": "乙"}})]
        self.save(*private, chat("public"))
        for cloud in (True, None):
            self.assertEqual(self.ids(query="marker", cloud=cloud), ["public"])
            self.assertEqual(self.ids(cloud=cloud), ["public"])
            for entry in private:
                for args in ({}, {"around_turn": 0}):
                    denied = self.search(session_id=entry["id"], cloud=cloud, **args)
                    self.assertEqual(denied, self.search(session_id="unknown", cloud=cloud, **args))
                    self.assertTrue(self.search(session_id=entry["id"], cloud=False, **args)["ok"])
        self.assertEqual(len(self.ids(query="marker", cloud=False)), 5)
        self.assertFalse(store.session_search(self.root, {"session_id": "private", "allow_cloud": False})["ok"])

    def test_archive_privacy_change_during_query(self):
        self.save(chat("was_public"))
        self.assertEqual(self.ids(), ["was_public"])
        discover = store._discover

        def replace_after_read(*args):
            result = discover(*args)
            if result["results"]:
                self.save(chat("was_public", directLocalOnly=True))
            return result

        with patch.object(store, "_discover", side_effect=replace_after_read):
            self.assertEqual(self.ids(query="marker"), [])
        self.assertEqual(self.ids(cloud=False), ["was_public"])

    def test_volatile_workspace_is_excluded_even_before_swift_resaves_archive(self):
        self.save(chat("old"), chat("never", privateSession=True), chat("temporary", memoryOnly=True))
        self.assertEqual(self.ids(cloud=False), ["old"])
        policy = self.root / "memory-only-workspaces.json"
        policy.write_text(json.dumps({"/work": []}))
        self.assertEqual(self.ids(cloud=False), [])
        self.assertFalse(self.search(session_id="old")["ok"])
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM sessions").fetchone()[0], 0)
        policy.unlink()
        self.assertEqual(self.ids(cloud=False), ["old"])

    def test_internal_and_arena_children_skipped_with_original_turn_numbers(self):
        self.save(chat("controller", turn(arena={})), chat("player", arenaParentID="controller"),
                  chat("explicit", arenaContender=True), chat("worker", source="subagent"),
                  chat("visible", turn("in-progress", state="working"), turn(state="failed"), turn(state="stopped")))
        self.assertCountEqual(self.ids(cloud=False), ["visible", "controller"])
        self.assertTrue(self.search(session_id="controller")["session"]["is_arena"])
        self.assertNotIn("in-progress", str(self.search(session_id="visible")))
        self.assertEqual([r["turn_index"] for r in self.search(session_id="visible")["turns"]], [1, 2])
        with closing(sqlite3.connect(self.db)) as db:
            self.assertEqual(db.execute("SELECT count(*) FROM sessions").fetchone()[0], 2)
            self.assertEqual(db.execute("SELECT count(*) FROM turns").fetchone()[0], 3)


if __name__ == "__main__":
    unittest.main()
