import os
from pathlib import Path
import subprocess
import tempfile
import unittest
from unittest.mock import Mock, patch

from checkpoints import CheckpointRecorder
from command_policy import CommandPolicy
from live_group import Redirect
from local_tools import Tools
from verification_gate import VerificationConfig, _commands, run_verification


class VerificationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        root = Path(temp.name).resolve()
        support = patch.dict(os.environ, LOCAL_AGENT_SUPPORT_DIR=str(root / "support"))
        support.start()
        self.addCleanup(support.stop)
        self.space = root / "工作区"
        self.space.mkdir()
        self.events = []
        self.tools = Tools(self.space, Mock(return_value=False))
        self.tools.command_policy = CommandPolicy(self.space)
        self.recorder = self.tools.checkpoint_recorder = CheckpointRecorder(self.space, "turn-1")
        self.tools.write_file("result.txt", "original")

    def emit(self, kind, **fields):
        self.events.append((kind, fields))

    def verify(self, command="", repair=None, enabled=True):
        settings = {"enabled": enabled, "command": command, "autoRepair": repair is not None}
        config = VerificationConfig.from_request({"verificationGate": settings})
        return run_verification(config, self.tools, self.recorder, self.emit, repair)

    def test_explicit_enablement_only(self):
        for value in (None, True, {}, {"command": "echo hi"}, {"enabled": "true"}, {"enabled": 1}):
            self.assertFalse(VerificationConfig.from_request({"verificationGate": value}).enabled)
        self.assertIsNone(self.verify("echo hi", enabled=False))
        self.recorder = CheckpointRecorder(self.space, "empty-turn")
        self.assertIsNone(self.verify("echo hi"))
        self.assertFalse(self.events)

    def test_files_only_and_drift(self):
        report = self.verify()
        self.assertEqual(report["status"], "verified_files")
        self.assertEqual(report["command"], "")
        self.assertIsNone(report["exitCode"])
        self.assertIsNone(report["diffSummary"])
        self.assertEqual(report["changedFiles"], self.recorder.summary())
        (self.space / "result.txt").write_text("external")
        for command in ("", "/bin/echo ok"):
            repair = Mock()
            report = self.verify(command, repair)
            self.assertEqual(report["status"], "failed")
            self.assertIn("result.txt", report["outputExcerpt"])
            repair.assert_not_called()

    def test_custom_argv_does_not_enable_shell_or_change_model_grants(self):
        self.tools.command_policy = CommandPolicy(self.space, "strict")
        report = self.verify("/bin/echo 'literal value' '$(pwd)'")
        self.assertEqual(report["outputExcerpt"].strip(), "literal value $(pwd)")
        self.assertEqual((report["status"], report["exitCode"]), ("passed", 0))
        self.tools.authorize.assert_not_called()
        self.assertEqual(self.tools.call("run_command", {"argv": ["/bin/echo", "ok"]})["code"], "approval_denied")
        self.assertEqual(self.tools.call("run_command", {"argv": ["pwd"], "verification": True})["code"],
                         "invalid_arguments")
        self.assertFalse(self.tools.command_policy.turn)
        self.assertFalse(self.tools.command_policy.rules())

    def test_risk_confirmation_on_each_attempt_and_no_grant(self):
        self.tools.command_policy = CommandPolicy(self.space, "workspace")
        self.tools.command_decision = Mock(side_effect=[{"allow": True, "rememberPrefix": True}, {"allow": False}])
        repair = Mock()
        report = self.verify("/usr/bin/python3 -c 'raise SystemExit(7)'", repair)
        self.assertEqual(report["status"], "failed")
        self.assertIsNone(report["exitCode"])
        self.assertEqual(self.tools.command_decision.call_count, 2)
        self.assertIsNone(self.tools.command_decision.call_args.args[1])
        self.assertFalse(self.tools.command_policy.rules())
        self.assertEqual(self.events[-1][1]["code"], "approval_denied")
        repair.assert_called_once()

    def test_errors_never_trigger_repair_or_fallback(self):
        for command in ("echo '", "missing-verification-command", "python3 -c pass", "echo Shadworet"):
            with self.subTest(command=command):
                self.events.clear()
                repair = Mock()
                report = self.verify(command, repair)
                self.assertEqual((report["status"], report["exitCode"]), ("failed", None))
                self.assertTrue(report["outputExcerpt"])
                self.assertEqual([kind for kind, _ in self.events], ["toolStart", "tool"])
                self.assertFalse(self.events[-1][1]["ok"])
                repair.assert_not_called()
        self.tools.authorize.assert_called_once_with(["python3", "-c", "pass"])

    def test_nested_unittest_repairs_once_then_reruns_original_checks(self):
        test = ("import unittest\nfrom pathlib import Path\n"
                "class Checks(unittest.TestCase):\n"
                "    def test_file(self):\n"
                "        with Path('runs').open('a') as log: log.write('x')\n")
        (self.space / "test_root.py").write_text(test)
        package = self.space / "nested tests" / "package"
        package.mkdir(parents=True)
        (package / "__init__.py").touch()
        (package / "test_real.py").write_text(test + "        self.assertEqual(Path('result.txt').read_text(), 'fixed')\n")
        repair = Mock(side_effect=lambda _: self.tools.edit_file("result.txt", "original", "fixed"))
        report = self.verify(repair=repair)
        repair.assert_called_once()
        self.assertIn('"exitCode": 1', repair.call_args.args[0])
        self.assertIn("AssertionError", repair.call_args.args[0])
        self.assertEqual((report["status"], report["exitCode"], report["repairAttempts"]), ("repaired", 0, 1))
        self.assertEqual(report["changedFiles"][0]["bytes"], 5)
        self.assertEqual((self.space / "runs").read_text(), "xxxx")
        self.assertEqual([e["ok"] for kind, e in self.events if kind == "tool"], [True, False, True, True])
        self.assertTrue(all(fields["name"] == "verify_gate" for _, fields in self.events))

    def test_zero_discovered_tests_not_passing(self):
        (self.space / "test_empty.py").write_text("# no TestCase\n")
        repair = Mock()
        report = self.verify(repair=repair)
        self.assertEqual(report["status"], "failed")
        self.assertIn("Ran 0 tests", report["outputExcerpt"])
        repair.assert_not_called()
        (self.space / "unittest.py").write_text("print('no test summary')\n")
        self.assertEqual(self.verify()["status"], "failed")

    def test_repair_error_preserves_failure_and_no_phantom_retry(self):
        report = self.verify("/usr/bin/false", Mock(side_effect=ValueError("修复失败")))
        self.assertIn("修复失败", report["outputExcerpt"])
        self.assertEqual(report["status"], "failed")
        self.assertEqual(report["exitCode"], 1)
        self.assertEqual([kind for kind, _ in self.events], ["toolStart", "tool"])

    def test_truncated_failure_and_retry_keep_diagnostic_ends(self):
        (self.space / "fail.py").write_text("print('begin' + 'x' * 20000 + 'end')\nraise SystemExit(3)\n")
        repair = Mock()
        report = self.verify("/usr/bin/python3 fail.py", repair)
        self.assertEqual(report["exitCode"], 3)
        self.assertLessEqual(len(report["outputExcerpt"]), 3000)
        for text in (report["outputExcerpt"], repair.call_args.args[0]):
            self.assertIn("begin", text)
            self.assertIn("end", text)

    def test_no_repair_switch_and_second_failure(self):
        self.assertEqual(self.verify("/usr/bin/false")["repairAttempts"], 0)
        repair = Mock()
        report = self.verify("/usr/bin/false", repair)
        self.assertEqual((report["status"], report["repairAttempts"], report["exitCode"]), ("failed", 1, 1))
        repair.assert_called_once()
        for cancellation in (KeyboardInterrupt(), Redirect([])):
            with self.assertRaises(type(cancellation)):
                self.verify("/usr/bin/false", Mock(side_effect=cancellation))

    def test_package_selection_with_real_test_script_only(self):
        config = VerificationConfig(enabled=True)
        package = self.space / "package.json"
        package.write_text('{"scripts":{"build":"echo build"}}')
        self.assertEqual(_commands(config, self.space), [])
        package.write_text('{"scripts":{"test":"echo test"}}')
        self.assertEqual(_commands(config, self.space), [["npm", "test"]])
        for name, command in (("go.mod", "go test ./..."), ("Cargo.toml", "cargo check"),
                              ("Package.swift", "swift test")):
            (self.space / name).touch()
            self.assertEqual(_commands(config, self.space), [command.split()])

    def test_scoped_git_diff_uses_literal_paths_and_untracked_new_files(self):
        def git(*args):
            return subprocess.check_output(["/usr/bin/git", "-c", "core.hooksPath=/dev/null", *args], cwd=self.space)
        git("init", "-q")
        for file in ("*.md", "other.md"):
            (self.space / file).write_text("before\n")
        git("add", ".")
        self.tools.edit_file("*.md", "before", "after\nline two")
        (self.space / "other.md").write_text("unrelated\n")
        self.tools.write_file("new.txt", "one\ntwo")
        index = git("ls-files", "--stage")
        self.assertEqual(self.verify()["diffSummary"], "+4 -1")
        self.assertEqual(git("ls-files", "--stage"), index)
