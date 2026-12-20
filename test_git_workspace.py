import subprocess
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from desktop import git_workspace as work
from local_tools import Tools


class GitWorkspaceTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        self.storage, self.repo = root / "worktrees", root / "项目 A"
        self.repo.mkdir()
        self.git(self.repo, "init", "-q", "-b", "main")
        (self.repo / "price.txt").write_text("price = 10\n")
        self.git(self.repo, "add", ".")
        self.git(self.repo, "commit", "-qm", "base")
        self.info = work.inspect_repo(self.repo)

    def git(self, directory, *args):
        return subprocess.check_output(["/usr/bin/git", "-c", "core.hooksPath=/dev/null",
            "-c", "user.name=Fixture", "-c", "user.email=fixture@localhost",
            "-c", "commit.gpgsign=false", "-C", str(directory), *args], text=True)

    def create(self, *names):
        return work.create(self.info, self.storage, names)

    def arena(self, *names):
        self.git(self.repo, "config", "user.name", "Fixture")
        self.git(self.repo, "config", "user.email", "fixture@localhost")
        self.git(self.repo, "config", "commit.gpgsign", "false")
        return self.create(*names)

    def precheck(self, link):
        return work.main({"op": "checkMerge", "link": link})

    def adopt(self, link, **options):
        return work.main({"op": "applyWinner", "storage": self.storage, "link": link,
                          "commitMessage": "采纳方案", **options})

    def git_state(self):
        gitdir = self.repo / ".git"
        return {p.relative_to(gitdir): p.read_bytes() for p in gitdir.rglob("*") if p.is_file()}

    def test_desk_snapshot_limits_changes_to_chat_directory(self):
        child = self.repo / "单独工程"
        child.mkdir()
        (child / "新文档.txt").write_text("一\n二\n")
        (self.repo / "price.txt").write_text("do not show in child\n")
        before = self.git_state()
        result = work.main({"op": "deskSnapshot", "source": str(child)})
        self.assertEqual(result["files"], [{"path": "单独工程/新文档.txt", "status": "?"}])
        self.assertEqual(result["link"]["base"], "HEAD")
        self.assertEqual(self.git_state(), before)
        self.assertEqual(work.main({"op": "deskSnapshot", "source": str(self.repo.parent)})["files"], [])

    def test_desk_snapshot_inspects_unborn_without_creating_a_commit_or_index(self):
        repo = self.repo.parent / "空白仓库"
        repo.mkdir()
        self.git(repo, "init", "-q", "-b", "main")
        (repo / "草稿.md").write_text("尚未提交\n")
        request = {"op": "deskSnapshot", "source": str(repo)}
        result = work.main(request)
        self.assertTrue(result["unborn"])
        self.assertFalse((repo / ".git/index").exists())
        self.assertEqual(result["files"][0]["status"], "?")
        self.git(repo, "add", "草稿.md")
        before = (repo / ".git/index").read_bytes()
        result = work.main(request)
        self.assertEqual(result["files"][0]["status"], "A")
        page = work.main({"op": "lines", "link": result["link"], "file": "草稿.md"})
        self.assertTrue(any("尚未提交" in line["text"] for line in page["lines"]))
        self.assertEqual((repo / ".git/index").read_bytes(), before)
        with self.assertRaises(ValueError):
            work.inspect_repo(repo)
        with self.assertRaises(ValueError):
            work.main({**request, "link": work.main({"op": "ordinary", "source": str(self.repo)})})

    def test_arena_stats_project_final_contents_without_mutating_index_objects_or_refs(self):
        link, second = self.arena("甲", "乙")
        path = Path(link["path"])
        (path / "price.txt").write_text("price = 12\n")
        self.git(path, "commit", "-qam", "already committed")
        (path / "staged").write_text("one\n")
        (path / "binary").write_bytes(b"a\0b\nc")
        self.git(path, "add", ".")
        (path / "staged").write_text("one\ntwo\n")
        (path / "-中文\t草稿\n.txt").write_text("first\nlast")
        (path / "untracked.dat").write_bytes(b"\0binary\n")
        (self.repo / ".git/info/exclude").write_text("ignored.log\n")
        (path / "ignored.log").write_text("no\n")
        before = self.git_state()
        result = work.main({"op": "stats", "link": link})
        self.assertEqual((result["changedFiles"], result["addedLines"], result["removedLines"],
                          result["commits"]), (5, 5, 1, 1))
        self.assertEqual(result["files"], work.files(link))
        self.assertEqual(work.main({"op": "stats", "link": second})["changedFiles"], 0)
        self.assertEqual(self.precheck(link)["tree"], result["tree"])
        self.assertEqual(self.git_state(), before)
        for i in range(25):
            (path / f"new{i}").write_text("new\n")
        result = work.main({"op": "stats", "link": link})
        self.assertEqual((result["changedFiles"], result["addedLines"]), (30, 30))
        self.assertEqual(result["files"], work.files(link)[:24])

    def test_arena_fast_forward_adopts_only_winner_and_detects_repeat(self):
        a, b = self.arena("a", "b")
        path = Path(a["path"])
        (path / "price.txt").unlink()
        (path / "new file").write_bytes(b"\0new")
        (Path(b["path"]) / "price.txt").write_text("do not adopt\n")
        plan = self.precheck(a)
        self.assertTrue(plan["canApply"] and plan["fastForward"])
        self.assertEqual((plan["targetBranch"], plan["changedFiles"]), ("main", 2))
        result = self.adopt(a, expectedSnapshot=plan["snapshot"])
        self.assertEqual(result["commitHash"], self.git(self.repo, "rev-parse", "--short", "HEAD").strip())
        self.assertEqual((result["changedFiles"], result["cleanedPaths"], result["warnings"]), (2, [], []))
        self.assertEqual(self.git(path, "rev-parse", "HEAD"), self.git(self.repo, "rev-parse", "HEAD"))
        self.assertEqual(self.git(path, "log", "-1", "--format=%s").strip(), "采纳方案")
        self.assertFalse((self.repo / "price.txt").exists())
        self.assertEqual((self.repo / "new file").read_bytes(), b"\0new")
        self.assertEqual((Path(b["path"]) / "price.txt").read_text(), "do not adopt\n")
        for checkout in (path, self.repo):
            self.assertFalse(self.git(checkout, "status", "--porcelain"))
        self.assertFalse(self.precheck(a)["canApply"])

    def test_arena_clean_committed_branch_and_explicit_loser_cleanup(self):
        a, b, c = self.arena("a", "b", "c")
        for link in (a, b):
            (Path(link["path"]) / "price.txt").write_text(link["branch"])
            self.git(link["path"], "commit", "-qam", "already committed")
        winner = self.git(a["path"], "rev-parse", "--short", "HEAD").strip()
        (Path(c["path"]) / "dirty").write_text("draft")
        result = self.adopt(a, cleanupLosers=[b, c])
        self.assertEqual(result["commitHash"], winner)
        self.assertEqual(result["cleanedPaths"], [b["path"], c["path"]])
        self.assertIn(b["branch"], result["warnings"][0])
        self.assertFalse(Path(b["path"]).exists() or Path(c["path"]).exists())
        self.assertTrue(Path(a["path"]).exists())
        self.assertIn(b["branch"], self.git(self.repo, "branch", "--list"))

    def test_arena_no_changes_dirty_main_and_stale_approval_are_non_destructive(self):
        link, = self.arena("work")
        path = Path(link["path"])
        self.assertEqual(self.precheck(link)["reason"], "该方案没有任何文件改动")
        with self.assertRaisesRegex(ValueError, "没有任何文件改动"):
            self.adopt(link)
        (path / "draft").write_text("one")
        plan = self.precheck(link)
        (path / "draft").write_text("two")
        with self.assertRaisesRegex(ValueError, "变化"):
            self.adopt(link, expectedSnapshot=plan["snapshot"])
        (self.repo / "private").write_text("never overwrite")
        for stage in (False, True):
            if stage:
                self.git(self.repo, "add", "private")
            before = self.git_state()
            check = self.precheck(link)
            self.assertFalse(check["canApply"])
            self.assertEqual(check["reason"], "主仓库有未提交的本地修改，请先提交或暂存后再合入胜出方案。")
            with self.assertRaisesRegex(ValueError, "主仓库有未提交"):
                self.adopt(link, expectedSnapshot=plan["snapshot"])
            self.assertEqual(self.git_state(), before)
        self.assertEqual((self.repo / "private").read_text(), "never overwrite")
        self.assertEqual((path / "draft").read_text(), "two")

    def test_arena_advanced_main_merges_in_isolation_and_rechecks_target(self):
        link, = self.arena("work")
        path = Path(link["path"])
        (path / "price.txt").write_text("winner\n")
        approval = self.precheck(link)
        (self.repo / "independent").write_text("keep\n")
        self.git(self.repo, "add", ".")
        self.git(self.repo, "commit", "-qm", "advanced")
        head = self.git(self.repo, "rev-parse", "HEAD")
        before = self.git_state()
        with self.assertRaisesRegex(ValueError, "变化"):
            self.adopt(link, expectedSnapshot=approval["snapshot"])
        check = self.precheck(link)
        self.assertTrue(check["canApply"])
        self.assertFalse(check["fastForward"])
        self.assertEqual(self.git_state(), before)
        result = self.adopt(link, expectedSnapshot=check["snapshot"])
        self.assertEqual(self.git(self.repo, "rev-parse", "HEAD^1"), head)
        self.assertEqual(self.git(self.repo, "rev-parse", "HEAD^2"), self.git(path, "rev-parse", "HEAD"))
        self.assertEqual(self.git(self.repo, "rev-parse", "--short", "HEAD").strip(), result["commitHash"])
        self.assertEqual((self.repo / "independent").read_text(), "keep\n")
        self.assertEqual((self.repo / "price.txt").read_text(), "winner\n")
        self.assertFalse(self.git(self.repo, "status", "--porcelain"))

    def test_arena_conflict_leaves_main_candidate_and_losers_untouched(self):
        link, second = self.arena("work", "second")
        path = Path(link["path"])
        (path / "price.txt").write_text("winner\n")
        (self.repo / "price.txt").write_text("mine\n")
        self.git(self.repo, "commit", "-qam", "conflict")
        before = self.git_state()
        plan = self.precheck(link)
        self.assertFalse(plan["canApply"])
        self.assertIn("冲突", plan["reason"])
        with self.assertRaisesRegex(ValueError, "冲突"):
            self.adopt(link, cleanupLosers=[second])
        self.assertEqual(self.git_state(), before)
        self.assertEqual((self.repo / "price.txt").read_text(), "mine\n")
        self.assertEqual((path / "price.txt").read_text(), "winner\n")
        self.assertTrue(Path(second["path"]).exists())

    def test_arena_rejects_ignored_collision_mismatched_paths_and_switched_branch(self):
        link, other = self.arena("work", "second")
        (Path(link["path"]) / "local").write_text("incoming\n")
        self.git(link["path"], "add", "-f", "local")
        for invalid in ({"storage": self.storage.parent}, {"cleanupLosers": [link]},
                        {"link": {**link, "repository": other["path"]}},
                        {"link": {**link, "branch": other["branch"]}}):
            with self.assertRaises(ValueError):
                work.main({"op": "applyWinner", "storage": self.storage, "link": link,
                           "commitMessage": "unsafe", **invalid})
        self.git(self.repo, "switch", "-qc", "unrelated")
        self.assertFalse(self.precheck(link)["canApply"])
        self.git(self.repo, "switch", "-q", "main")
        plan = self.precheck(link)
        self.assertTrue(plan["canApply"])
        (self.repo / ".git/info/exclude").write_text("local\n")
        (self.repo / "local").write_text("preserve\n")
        with self.assertRaisesRegex(ValueError, "忽略"):
            self.adopt(link, expectedSnapshot=plan["snapshot"])
        self.assertEqual((self.repo / "local").read_text(), "preserve\n")
        self.assertEqual(self.git(self.repo, "rev-parse", "HEAD").strip(), link["base"])

    def test_arena_ref_lock_and_failed_final_transaction_restore_main(self):
        link, second = self.arena("work", "second")
        (Path(link["path"]) / "price.txt").write_text("winner\n")
        lock = self.repo / ".git/refs/heads/main.lock"
        lock.touch()
        with self.assertRaisesRegex(ValueError, "锁定"):
            self.adopt(link, cleanupLosers=[second])
        lock.unlink()
        self.assertEqual((self.repo / "price.txt").read_text(), "price = 10\n")
        communicate = subprocess.Popen.communicate

        def reject_commit(process, *args, **kwargs):
            if args == ("commit\n",) and "update-ref" in process.args:
                self.assertEqual((self.repo / "price.txt").read_text(), "winner\n")
                return communicate(process, "abort\n")
            return communicate(process, *args, **kwargs)

        with patch.object(subprocess.Popen, "communicate", reject_commit):
            with self.assertRaisesRegex(ValueError, "未能更新"):
                self.adopt(link, cleanupLosers=[second])
        self.assertEqual((self.repo / "price.txt").read_text(), "price = 10\n")
        self.assertEqual(self.git(self.repo, "rev-parse", "HEAD").strip(), link["base"])
        self.assertFalse(self.git(self.repo, "status", "--porcelain"))
        self.assertTrue(Path(second["path"]).exists())

    def test_arena_preserves_hidden_main_edits_and_supports_legacy_links(self):
        link, = self.arena("legacy")
        link.pop("repositoryBranch")
        path = Path(link["path"])
        (path / "helper").write_text("inspect\n")
        (path / "helper").chmod(0o755)
        (path / "shortcut").symlink_to("helper")
        self.git(self.repo, "update-index", "--assume-unchanged", "price.txt")
        (self.repo / "price.txt").write_text("private\n")
        self.assertFalse(self.git(self.repo, "status", "--porcelain"))
        with self.assertRaisesRegex(ValueError, "跳过检查"):
            self.adopt(link)
        self.assertEqual((self.repo / "price.txt").read_text(), "private\n")
        self.git(self.repo, "update-index", "--no-assume-unchanged", "price.txt")
        self.git(self.repo, "commit", "-qam", "keep private edit")
        self.adopt(link)
        self.assertEqual((self.repo / "price.txt").read_text(), "private\n")
        self.assertTrue((self.repo / "shortcut").is_symlink())
        self.assertTrue((self.repo / "helper").stat().st_mode & 0o111)
        self.assertFalse(self.git(self.repo, "status", "--porcelain"))

    def test_arena_required_smudge_and_mid_checkout_failures_restore_files_and_index(self):
        link, second = self.arena("work", "second")
        path = Path(link["path"])
        (path / "price.txt").write_text("winner")
        (path / "new").mkdir()
        (path / "new/draft").write_text("added")
        (path / "z.fail").write_text("fail")
        (path / ".gitattributes").write_text("*.fail filter=fixture\n")
        for key, value in (("clean", "cat"), ("smudge", "false"), ("required", "true")):
            self.git(self.repo, "config", "filter.fixture." + key, value)
        index = (self.repo / ".git/index").read_bytes()

        def assert_main_unchanged():
            self.assertEqual((self.repo / "price.txt").read_text(), "price = 10\n")
            self.assertEqual((self.repo / ".git/index").read_bytes(), index)
            self.assertFalse((self.repo / ".git/index.lock").exists())
            self.assertEqual(self.git(self.repo, "rev-parse", "HEAD").strip(), link["base"])
            self.assertTrue(Path(second["path"]).is_dir())
            self.assertEqual({p.name for p in self.repo.iterdir()}, {".git", "price.txt"})

        # Exercise the publisher directly in case a filter becomes required after precheck.
        self.git(path, "add", ".")
        self.git(path, "commit", "-qm", "candidate")
        tip = self.git(path, "rev-parse", "HEAD").strip()
        with self.assertRaisesRegex(ValueError, "smudge"):
            work.install_winner(self.repo, link, self.info, tip, tip)
        assert_main_unchanged()
        self.git(self.repo, "config", "--remove-section", "filter.fixture")
        real_link = work.os.link

        def fail_last_file(source, destination, **kwargs):
            if destination == self.repo / "z.fail":
                self.assertEqual((self.repo / "price.txt").read_text(), "winner")
                raise OSError("fixture: failed to install file")
            return real_link(source, destination, **kwargs)

        with patch.object(work.os, "link", fail_last_file):
            with self.assertRaisesRegex(OSError, "failed to install file"):
                self.adopt(link, cleanupLosers=[second])
        assert_main_unchanged()

    def test_arena_races_preserve_stage_before_lock_and_edits_during_publish(self):
        link, = self.arena("winner")
        (Path(link["path"]) / "price.txt").write_text("winner\n")
        path = self.repo / "price.txt"
        lock = self.repo / ".git/index.lock"
        real_link, rename = work.os.link, Path.rename

        def stage_before_lock(source, destination, **options):
            if destination == lock:
                path.write_text("new staged edit\n")
                self.git(self.repo, "add", "price.txt")
                path.write_text("price = 10\n")
            return real_link(source, destination, **options)

        with patch.object(work.os, "link", stage_before_lock):
            with self.assertRaisesRegex(ValueError, "主仓库有未提交"):
                self.adopt(link)
        self.assertEqual(self.git(self.repo, "show", ":price.txt"), "new staged edit\n")
        self.assertEqual(path.read_text(), "price = 10\n")
        self.git(self.repo, "restore", "--staged", "price.txt")

        def edit_just_before_move(source, destination):
            if source == path:
                self.assertTrue(lock.exists())
                source.write_text("edit during checkout\n")
            return rename(source, destination)

        with patch.object(Path, "rename", edit_just_before_move):
            with self.assertRaisesRegex(ValueError, "主仓库有未提交"):
                self.adopt(link)
        self.assertEqual(path.read_text(), "edit during checkout\n")
        path.write_text("price = 10\n")
        self.git(self.repo, "update-index", "--refresh")

        def edit_new_file(source, destination, **options):
            result = real_link(source, destination, **options)
            if destination == path:
                destination.write_text("edit after publication\n")
            return result

        with patch.object(work.os, "link", edit_new_file):
            with self.assertRaisesRegex(ValueError, "内容不一致"):
                self.adopt(link)
        self.assertEqual(path.read_text(), "edit after publication\n")
        self.assertEqual(self.git(self.repo, "show", ":price.txt"), "price = 10\n")
        self.assertEqual(self.git(self.repo, "rev-parse", "HEAD").strip(), link["base"])
        self.assertFalse(lock.exists())

    def test_arena_preview_never_runs_custom_filter_or_merge_driver(self):
        link, = self.arena("test")
        path = Path(link["path"])
        marker = self.storage / "external-driver-ran"
        self.git(self.repo, "config", "filter.fixture.clean", f"touch '{marker}' && cat")
        self.git(self.repo, "config", "filter.fixture.required", "true")
        self.git(self.repo, "config", "merge.fixture.driver", f"touch '{marker}'")
        (path / "price.txt").write_text("candidate\n")
        self.assertTrue(self.precheck(link)["canApply"])  # Installed, but unused.
        attributes = self.repo / ".git/info/attributes"
        attributes.write_text("price.txt filter=fixture\n")
        with self.assertRaisesRegex(ValueError, "过滤器"):
            work.main({"op": "stats", "link": link})
        self.assertIn("过滤器", self.precheck(link)["reason"])
        self.assertFalse(marker.exists())
        attributes.write_text("price.txt merge=fixture\n")
        (self.repo / "price.txt").write_text("main\n")
        self.git(self.repo, "commit", "-qam", "advanced")
        before = self.git_state()
        self.assertFalse(self.precheck(link)["canApply"])
        self.assertEqual(self.git_state(), before)
        self.assertFalse(marker.exists())

    def test_ordinary_review_and_commit(self):
        child = self.repo / "sub"
        child.mkdir()
        link = work.main({"op": "ordinary", "source": child})
        self.assertEqual(link["base"], "HEAD")
        (child / "new").write_text("one\n")
        self.assertEqual(work.page(link, "sub/new")["lines"][-1]["text"], "one")
        self.git(self.repo, "config", "user.name", "")
        with self.assertRaisesRegex(ValueError, "user.name"):
            work.main({"op": "commit", "link": link, "message": "deliver"})
        self.assertFalse(self.git(self.repo, "diff", "--cached", "--name-only"))
        self.git(self.repo, "config", "user.name", "Fixture")
        self.git(self.repo, "config", "user.email", "")
        with self.assertRaisesRegex(ValueError, "user.email"):
            work.main({"op": "commit", "link": link, "message": "deliver"})
        with self.assertRaisesRegex(ValueError, "填写提交说明"):
            work.main({"op": "commit", "link": link, "message": "  "})
        self.git(self.repo, "config", "user.email", "fixture@localhost")
        self.git(self.repo, "config", "commit.gpgsign", "false")
        result = work.main({"op": "commit", "link": link, "message": "deliver"})
        self.assertEqual(result, self.git(self.repo, "rev-parse", "--short", "HEAD").strip())
        self.assertEqual(work.files(link), [])
        with self.assertRaisesRegex(ValueError, "没有待提交"):
            work.main({"op": "commit", "link": link, "message": "nothing"})

    def test_commit_keeps_task_baseline_and_detached_ordinary_review(self):
        link, = self.create("builder")
        path = Path(link["path"])
        self.git(path, "config", "user.name", "Fixture")
        self.git(path, "config", "user.email", "fixture@localhost")
        self.git(path, "config", "commit.gpgsign", "false")
        (path / "price.txt").unlink()
        (path / "extra.txt").write_text("one\n")
        tip = work.main({"op": "commit", "link": link, "message": "deliver both"})
        self.assertEqual(work.main({"op": "summary", "link": link}), {
            "count": 1, "latest": tip + " deliver both", "changed": 0})
        self.assertEqual({f["path"] for f in work.files(link)}, {"extra.txt", "price.txt"})
        self.assertFalse(work.files({**link, "base": "HEAD"}))
        self.assertEqual(self.git(self.repo, "rev-parse", "HEAD").strip(), link["base"])
        self.git(self.repo, "switch", "-q", "--detach")
        ordinary = work.main({"op": "ordinary", "source": self.repo})
        (self.repo / "price.txt").write_text("changed\n")
        self.assertEqual(work.page(ordinary, "price.txt")["lines"][-1]["text"], "changed")

    def test_cross_file_queue_checks_every_anchor_against_its_own_baseline(self):
        link, = self.create("engineer")
        path = Path(link["path"])
        (path / "price.txt").write_text("delivered\n")
        self.git(path, "commit", "-qam", "first")
        (path / "draft.txt").write_text("work\n")
        first, second = [work.page(link, name)["lines"][-1] for name in ("price.txt", "draft.txt")]
        queue = [{"file": "price.txt", "line": first, "baseline": link["base"]},
                 {"file": "draft.txt", "line": second, "baseline": "HEAD"},
                 {"file": "draft.txt", "line": second, "baseline": "HEAD"}]
        req = {"op": "checkReview", "link": link, "reviews": queue}
        self.assertEqual(work.main(req), [])
        queue[0]["baseline"] = "HEAD"
        (path / "draft.txt").unlink()
        self.assertEqual(work.main(req), [0, 1, 2])
        queue[0].update(baseline=link["base"], branch="different")
        self.assertEqual(work.main(req), [0, 1, 2])

    def test_remove_rejects_external_checkout_and_retains_unmerged_branch(self):
        external, = work.create(self.info, self.storage.parent / "external", ["outside"])
        self.storage.mkdir()
        with self.assertRaises(ValueError):
            work.main({"op": "remove", "link": external, "storage": self.storage})
        self.assertTrue(Path(external["path"]).is_dir())
        clean, advanced = self.create("clean", "advanced")
        path = Path(advanced["path"])
        (path / "new").write_text("save")
        self.git(path, "add", ".")
        self.git(path, "commit", "-qm", "unmerged")
        for link in (clean, advanced):
            (Path(link["path"]) / "dirty").write_text("local")
            self.assertTrue(work.main({"op": "remove", "link": link, "storage": self.storage}))
            self.assertFalse(Path(link["path"]).exists())
        branches = self.git(self.repo, "branch", "--list")
        self.assertNotIn(clean["branch"], branches)
        self.assertIn(advanced["branch"], branches)

    def test_remove_rejects_alias_and_main_checkout_and_honors_explicit_branch_deletion(self):
        link, = self.create("cleaner")
        alias = self.storage / "alias"
        alias.symlink_to(link["path"], target_is_directory=True)
        ordinary = work.main({"op": "ordinary", "source": self.repo})
        for target in (ordinary, {**link, "path": str(alias)}):
            with self.assertRaises(ValueError):
                work.main({"op": "remove", "storage": self.storage, "link": target, "deleteUnmergedBranch": True})
        path = Path(link["path"])
        self.assertTrue(path.is_dir() and self.repo.is_dir())
        self.git(path, "commit", "-q", "--allow-empty", "-m", "only on task branch")
        work.main({"op": "remove", "storage": self.storage, "link": link, "deleteUnmergedBranch": True})
        self.assertFalse(path.exists())
        self.assertFalse(self.git(self.repo, "branch", "--list", link["branch"]))

    def test_ref_lock_after_removal_reports_retained_branch_without_restoring_chat(self):
        link, = self.create("locked")
        lock = Path(link["commonDir"]) / ("refs/heads/" + link["branch"] + ".lock")
        lock.touch()
        result = work.main({"op": "remove", "storage": self.storage, "link": link})
        self.assertFalse(result["branchRemoved"])
        self.assertIn(link["branch"], result["warning"])
        self.assertFalse(Path(link["path"]).exists())
        self.assertIn(link["branch"], self.git(self.repo, "branch", "--list"))

    def test_two_workers_review_files_and_stale_feedback(self):
        (self.repo / "price.txt").write_text("original draft\n")
        a, b = self.create("工程师", "评审员")
        for link, replacement in [(a, "12"), (b, "14")]:
            self.assertEqual(link["base"], self.info["base"])
            self.assertTrue(Tools(link["path"], lambda _: False).call(
                "edit_file", dict(path="price.txt", old="10", new=replacement))["ok"])
        self.assertNotEqual(a["branch"], b["branch"])
        self.assertEqual((self.repo / "price.txt").read_text(), "original draft\n")
        self.assertEqual((Path(b["path"]) / "price.txt").read_text(), "price = 14\n")
        self.git(a["path"], "commit", "-qam", "agent A")
        file = work.files(a)[0]
        self.assertEqual(file, {"path": "price.txt", "status": "M"})
        lines = work.page(a, file["path"])["lines"]
        removed, added = [line for line in lines if line["kind"] in ("remove", "add")]
        self.assertEqual((removed["old"], added["new"], added["text"]), (1, 1, "price = 12"))
        self.assertTrue(work.check_line(a, "price.txt", added))
        self.assertRaises(ValueError, work.check_line, b, "price.txt", added)
        (Path(a["path"]) / "price.txt").write_text("price = 13\n")
        self.assertRaises(ValueError, work.check_line, a, "price.txt", added)

    def test_untracked_literal_paths_binary_symlink_and_paging(self):
        link, = self.create("Agent")
        path = Path(link["path"])
        name = "-[中文]\t草稿.txt"
        (path / name).write_text("".join(f"{k}\n" for k in range(630)))
        (path / "bin").write_bytes(b"a\0b")
        (path / "ref").symlink_to(self.repo / "price.txt")
        self.assertEqual({item["path"] for item in work.files(link)}, {name, "bin", "ref"})
        first = work.page(link, name)
        second = work.page(link, name, first["nextOffset"])
        self.assertEqual(first["lines"][-1]["new"] + 1, second["lines"][0]["new"])
        self.assertFalse(work.page(link, "bin")["lines"])
        self.assertEqual(work.page(link, "ref")["lines"][-1]["text"], str(self.repo / "price.txt"))
        self.assertRaises(ValueError, work.page, link, "../price.txt")
        self.git(path, "add", "--", name)
        self.assertEqual(next(f["status"] for f in work.files(link) if f["path"] == name), "A")

    def test_lost_directory_wrong_branch_and_failed_batch(self):
        link, = self.create("first")
        self.git(link["path"], "switch", "--detach", "-q")
        self.assertRaises(ValueError, work.verify, link)
        self.git(link["path"], "switch", "-q", link["branch"])
        self.assertRaises(ValueError, work.verify, link, self.repo)
        count = self.git(self.repo, "worktree", "list", "--porcelain")
        original = work.create_one
        def fail_second(info, storage, name):
            if name == "fail":
                raise ValueError("fixture failure")
            return original(info, storage, name)
        with patch.object(work, "create_one", side_effect=fail_second):
            self.assertRaises(ValueError, self.create, "ok", "fail")
        self.assertEqual(self.git(self.repo, "worktree", "list", "--porcelain"), count)
        Path(link["path"]).rename(Path(link["path"]).with_name("moved"))
        self.assertRaises(ValueError, work.verify, link)

    def test_worker_rejects_switched_branch_before_inference(self):
        from desktop import bridge
        link, = self.create("临时成员")
        self.git(link["path"], "switch", "--detach", "-q")
        with patch.object(bridge, "LocalModel") as model:
            with self.assertRaisesRegex(ValueError, "分支"):
                bridge.run_request(dict(op="run", prompt="读取清单", workspace=link["path"], gitWorkspace=link))
            model.assert_not_called()

    def test_unborn_repo_and_start_point_changed(self):
        unborn = self.storage.parent / "未提交项目"
        unborn.mkdir()
        self.git(unborn, "init", "-q")
        with self.assertRaisesRegex(ValueError, "首个提交"):
            work.inspect_repo(unborn)
        self.git(self.repo, "commit", "--allow-empty", "-qm", "new base")
        with self.assertRaisesRegex(ValueError, "起点已变化"):
            self.create("agent")
        self.assertFalse(self.storage.exists())
