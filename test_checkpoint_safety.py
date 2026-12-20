"""Safety and failure-path regressions for on-disk checkpoints."""

from concurrent.futures import ThreadPoolExecutor
import json
import os
from pathlib import Path
import stat
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import checkpoints
from local_tools import Tools


class CheckpointSafety(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.root = Path(root.name).resolve()
        self.workspace = self.root / "项目"
        self.workspace.mkdir()
        self.support = self.root / "support"
        env = patch.dict(os.environ, LOCAL_AGENT_SUPPORT_DIR=str(self.support))
        env.start()
        self.addCleanup(env.stop)
        self.key = "turn-id"
        self.folder = self.support / "checkpoints" / self.key
        self.tools = Tools(self.workspace, lambda argv: False)
        self.recorder = self.tools.checkpoint_recorder = checkpoints.CheckpointRecorder(self.workspace, self.key)

    def restore(self, **kwargs):
        return checkpoints.restore_checkpoint(self.workspace, self.key, **kwargs)

    def test_racing_workers_keep_all_originals_and_private_modes(self):
        workers = 5
        for i in range(workers):
            (self.workspace / str(i)).write_text("原始内容")
        code = """
from checkpoints import CheckpointRecorder
from local_tools import Tools
import sys
space, key, path = sys.argv[1:]
tools = Tools(space, lambda argv: False)
tools.checkpoint_recorder = CheckpointRecorder(space, key)
tools.edit_file(path, '原始', '新')
"""
        def edit(i):
            subprocess.run([sys.executable, "-B", "-c", code, str(self.workspace), self.key, str(i)],
                           cwd=Path(__file__).parent, timeout=15, check=True)

        with ThreadPoolExecutor(max_workers=workers) as pool:
            list(pool.map(edit, range(workers)))
        for item in [self.folder.parent, self.folder, *self.folder.rglob("*")]:
            self.assertEqual(stat.S_IMODE(item.stat().st_mode), 0o700 if item.is_dir() else 0o600)
        paths, conflicts = self.restore()
        self.assertFalse(conflicts)
        self.assertCountEqual(paths, [str(i) for i in range(workers)])
        self.assertTrue(all((self.workspace / p).read_text() == "原始内容" for p in paths))

    def test_conflicts_and_confirmation_are_checked_before_any_restore(self):
        self.tools.write_file("one", "agent")
        self.tools.write_file("two", "agent")
        self.tools.write_file("three", "agent")
        (self.workspace / "two").write_text("external")
        (self.workspace / "three").chmod(0o755)
        with self.assertRaises(ValueError):
            self.restore(force=True, expected_paths=["one", "two"])
        with self.assertRaises(ValueError):
            self.restore(force=True, expected_paths="one")
        self.assertEqual(self.restore(), ([], ["two", "three"]))
        self.assertTrue((self.workspace / "one").is_file())
        self.assertEqual((self.workspace / "two").read_text(), "external")
        with self.assertRaises(ValueError):
            self.tools.edit_file("two", "external", "overwrite")
        with self.assertRaises(ValueError):
            self.recorder.verify_files()
        paths = ["one", "two", "three"]
        self.assertEqual(self.restore(force=True, expected_paths=paths), (paths, []))
        self.assertEqual(list(self.workspace.iterdir()), [])

    def test_interruption_after_rename_preserves_preimage(self):
        path = self.workspace / "file"
        path.write_bytes(b"base\r\n")
        replace = os.replace
        def interrupt(src, dst, **kwargs):
            replace(src, dst, **kwargs)
            if dst == path.name:
                raise KeyboardInterrupt

        with patch("os.replace", side_effect=interrupt), self.assertRaises(KeyboardInterrupt):
            self.tools.edit_file(path.name, "base", "new")
        self.assertEqual(path.read_bytes(), b"new\r\n")
        self.recorder.verify_files()
        self.assertEqual(self.restore(), (["file"], []))
        self.assertEqual(path.read_bytes(), b"base\r\n")

    def test_failed_publications_never_claim_external_files(self):
        path = self.workspace / "file"
        path.write_text("manual")
        with self.assertRaises(FileExistsError):
            self.tools.write_file(path.name, "new")
        with patch("local_tools.publish_bytes", side_effect=OSError("failed")), self.assertRaises(OSError):
            self.tools.edit_file(path.name, "manual", "agent")
        self.assertFalse(self.recorder.has_changes)
        self.assertEqual(checkpoints.inspect_checkpoint(self.workspace, self.key), [])
        self.tools.edit_file(path.name, "manual", "agent")
        with patch("local_tools.publish_bytes", side_effect=OSError("failed")), self.assertRaises(OSError):
            self.tools.edit_file(path.name, "agent", "failed")
        self.recorder.verify_files()
        self.assertEqual(self.restore(), (["file"], []))
        self.assertEqual(path.read_text(), "manual")

    def test_tampered_backup_blocks_entire_restore_even_when_forced(self):
        self.tools.write_file("created", "keep")
        path = self.workspace / "file"
        path.write_text("manual")
        self.tools.edit_file(path.name, "manual", "agent")
        backup = self.folder / self.recorder.files["file"]["blob"]
        backup.write_text("corrupted")
        with self.assertRaises(ValueError):
            self.restore(force=True)
        self.assertEqual(path.read_text(), "agent")
        self.assertEqual((self.workspace / "created").read_text(), "keep")

    def test_never_follows_changed_parent_or_leaf_even_with_force(self):
        self.tools.write_file("nested/file", "agent")
        nested = self.workspace / "nested"
        outside = self.root / "outside"
        nested.rename(outside)
        nested.symlink_to(outside)
        with self.assertRaises((OSError, ValueError)):
            self.restore(force=True)
        nested.unlink()
        nested.mkdir()
        (nested / "file").symlink_to(outside / "file")
        with self.assertRaises((OSError, ValueError)):
            self.restore(force=True)
        self.assertEqual((outside / "file").read_text(), "agent")

    def test_tampered_paths_and_cross_workspace_discard_are_rejected(self):
        self.tools.write_file("created", "keep")
        with self.assertRaises(ValueError):
            checkpoints.discard_checkpoint(self.root, self.key)
        path = self.folder / "manifest.json"
        manifest = json.loads(path.read_text())
        outside = self.root / "outside"
        outside.write_text("private")
        for malicious in ("../outside", str(outside), "./created", "", ".", "a/../created"):
            manifest["files"][0]["path"] = malicious
            path.write_text(json.dumps(manifest))
            with self.assertRaises(ValueError):
                self.restore(force=True)
        self.assertEqual(outside.read_text(), "private")
        self.assertEqual((self.workspace / "created").read_text(), "keep")

    def test_never_records_changes_to_its_own_store(self):
        tools = Tools(self.root, lambda argv: False)
        tools.checkpoint_recorder = checkpoints.CheckpointRecorder(self.root, self.key)
        tools.write_file("file", "value")
        manifest = self.folder / "manifest.json"
        original = manifest.read_bytes()
        with self.assertRaises(ValueError):
            tools.edit_file(str(manifest), "created", "modified")
        self.assertEqual(manifest.read_bytes(), original)

    def test_case_alias_is_one_change_on_case_insensitive_volumes(self):
        self.tools.write_file("Docs/ReadMe", "first")
        if not (self.workspace / "docs/readme").exists():
            self.skipTest("case-sensitive volume")
        self.tools.edit_file("docs/readme", "first", "last")
        self.assertEqual(self.recorder.summary(), [{"path": "Docs/ReadMe", "action": "created", "bytes": 4}])
        self.assertEqual(self.restore(), (["Docs/ReadMe"], []))
        self.assertFalse((self.workspace / "Docs").exists())

    def test_missing_parent_needs_force_to_recover_originals(self):
        target = self.workspace / "dir" / "file"
        target.parent.mkdir()
        target.write_text("before")
        self.tools.edit_file("dir/file", "before", "after")
        target.unlink()
        target.parent.rmdir()
        self.assertEqual(self.restore(), ([], ["dir/file"]))
        self.assertFalse(target.parent.exists())
        self.assertEqual(self.restore(force=True), (["dir/file"], []))
        self.assertEqual(target.read_text(), "before")

    def test_pruning_preserves_existing_and_nonempty_directories(self):
        parent = self.workspace / "parent"
        parent.mkdir()
        self.tools.write_file("parent/new/empty/a", "x")
        self.tools.write_file("parent/new/other/b", "x")
        marker = parent / "new/other/user"
        marker.touch()
        self.tools.write_file("parent/sibling", "x")
        self.restore()
        self.assertFalse((parent / "new/empty").exists())
        self.assertTrue(marker.exists())
        self.assertTrue(parent.exists())
        checkpoints.discard_checkpoint(self.workspace, self.key)
        self.assertFalse(self.folder.exists())

    def test_rejects_unrelated_pruning_requests(self):
        self.tools.write_file("new/file", "keep")
        unrelated = self.workspace / "empty"
        unrelated.mkdir()
        path = self.folder / "manifest.json"
        manifest = json.loads(path.read_text())
        info = unrelated.stat()
        manifest["created_dirs"]["empty"] = [info.st_dev, info.st_ino]
        path.write_text(json.dumps(manifest))
        with self.assertRaises(ValueError):
            self.restore(force=True)
        self.assertTrue(unrelated.is_dir())
        self.assertTrue((self.workspace / "new/file").is_file())


if __name__ == "__main__":
    unittest.main()
