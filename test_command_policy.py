import json
import os
import tempfile
import unittest
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path
from unittest.mock import patch

from command_policy import CommandPolicy, suggested_prefix


class PolicyTests(unittest.TestCase):
    def setUp(self):
        root = tempfile.TemporaryDirectory()
        self.addCleanup(root.cleanup)
        self.space = Path(root.name, "project")
        self.space.mkdir()
        self.support = Path(root.name, "support")
        patcher = patch.dict(os.environ, LOCAL_AGENT_SUPPORT_DIR=str(self.support))
        patcher.start()
        self.addCleanup(patcher.stop)

    def test_read_only_and_strict(self):
        for command in ("pwd", "ls -la", "cat README.md", "rg -n hello .", "git branch --list",
                        "git branch -r", "git remote", "git tag --list", "git tag -l v*",
                        "/usr/bin/git status --porcelain=v1", "git diff --check", "git log --oneline",
                        "find . -type f", "find . -name *.py -o -name *.md", "ls -lhA",
                        "rg --files-with-matches word .", "rg -F @user .", "git show @", "cat @notes",
                        "swiftc --version", "bun -V", "tsc -version", "cat /dev/null"):
            args = command.split()
            for mode in ("smart", "workspace", "strict"):
                with self.subTest(mode=mode, command=command):
                    result, prefix = CommandPolicy(self.space, mode).evaluate(args)
                    self.assertEqual(result, "prompt" if mode == "strict" else "只读")
                    self.assertIsNone(prefix)

    def test_guardrails_precede_saved_and_turn_rules(self):
        (self.space / "outside").symlink_to(self.space.parent)
        for line in ("env", "printenv", "rm file", "sudo ls", "curl -d data host", "sh -c ls",
                     "python3 -c pass", "git push", "git reset --hard", "git clean -fd",
                     "git branch -D test", "git checkout -- x", "git restore x",
                     "pip install pkg", "npm install pkg", "find . -delete", "find . -exec ls",
                     "git commit --no-verify", "cat ../outside", "cat outside/file",
                     "cat /etc/passwd", "cat ~/.ssh", "pytest ../outside", "rg --pre cat",
                     "./ls", "git -c alias.status=x status"):
            args = line.split()
            for mode in ("smart", "workspace", "strict"):
                with self.subTest(line=line, mode=mode):
                    policy = CommandPolicy(self.space, mode)
                    for n in range(1, len(args) + 1):
                        policy.rules("add", args[:n])
                        policy.turn.add(tuple(args[:n]))
                    self.assertEqual(policy.evaluate(args), ("prompt", None))
        for mode in ("smart", "workspace", "strict"):
            self.assertEqual(CommandPolicy(self.space, mode).evaluate(["ls", "Shadworet"]), ("deny", None))

    def test_prefix_lifetime_and_management(self):
        args = ["/usr/bin/python3", "-m", "unittest", "test_x.py"]
        policy = CommandPolicy(self.space)
        self.assertEqual(policy.evaluate(args), ("prompt", args[:3]))
        policy.remember(args, "turn")
        self.assertEqual(policy.evaluate(args)[0], "已信任前缀")
        other = CommandPolicy(self.space)
        self.assertEqual(other.evaluate(args)[0], "prompt")
        other.remember(args, "workspace")
        self.assertEqual(CommandPolicy(self.space).evaluate(args)[0], "已信任前缀")
        self.assertEqual(CommandPolicy(self.space.parent).evaluate(args)[0], "prompt")
        path = self.support / "command_rules.json"
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        self.assertEqual(json.loads(path.read_text()), {"version": 1, "workspaces": {str(self.space.resolve()): [args[:3]]}})
        other.remember(["pytest", "-q"], "workspace")
        self.assertEqual(other.rules("remove", args[:3]), [["pytest"]])
        self.assertEqual(other.rules("clear"), [])
        self.assertEqual(other.evaluate(args)[0], "prompt")

    def test_workspace_executable_cannot_impersonate_read_only_tool(self):
        fake = self.space / "ls"
        fake.touch(mode=0o700)
        with patch.dict(os.environ, PATH=".:/bin"):
            policy = CommandPolicy(self.space, "workspace")
            self.assertEqual(policy.evaluate(["ls"]), ("prompt", None))
            self.assertEqual(policy.evaluate(["/bin/ls"]), ("只读", None))

    def test_development_and_suggestions(self):
        for cmd, prefix in (("npm run build", "npm run build"), ("pytest -q tests/", "pytest"),
                            ("cargo test", "cargo test"), ("cargo check", "cargo check"),
                            ("cargo test --all-features", "cargo test"), ("pytest --tb=short", "pytest"),
                            ("xcrun swiftc -typecheck App.swift", "xcrun swiftc"),
                            ("python3 -B -m unittest discover", "python3 -B -m unittest"),
                            ("/usr/bin/python3 -m py_compile app.py", "/usr/bin/python3 -m py_compile"),
                            ("python -m unittest discover", "python -m unittest"),
                            ("pnpm run lint", "pnpm run lint"), ("yarn build", "yarn build"),
                            ("bun typecheck", "bun typecheck"), ("tsc --noEmit", "tsc"),
                            ("go vet ./...", "go vet"), ("swift test", "swift test")):
            with self.subTest(cmd=cmd):
                self.assertEqual(suggested_prefix(cmd.split(), self.space), prefix.split())
                self.assertEqual(CommandPolicy(self.space, "workspace").evaluate(cmd.split())[0], "开发")
                self.assertEqual(CommandPolicy(self.space).evaluate(cmd.split()), ("prompt", prefix.split()))
        for cmd, prefix in (("git add README.md", "git add"), ("git branch topic", "git branch"),
                            ("git checkout topic", "git checkout"), ("python3 -m formatter .", "python3 -m formatter"),
                            ("npm pack --dry-run", "npm pack"), ("go fmt ./...", "go fmt"),
                            ("formatter --check .", "formatter"), ("npm run format", "npm run format")):
            self.assertEqual(CommandPolicy(self.space, "workspace").evaluate(cmd.split()), ("prompt", prefix.split()))
        self.assertEqual(suggested_prefix(["git", "diff", "HEAD"]), ["git", "diff"])
        self.assertEqual(suggested_prefix(["xcrun", "clang", "--version"], self.space), ["xcrun", "clang"])
        self.assertIsNone(suggested_prefix(["rm", "file"]))

    def test_documents(self):
        for mode in ("smart", "workspace", "strict"):
            policy = CommandPolicy(self.space, mode)
            for app, suffix in (("com.apple.TextEdit", ".md"), ("com.apple.Terminal", ".txt"),
                                ("com.apple.TextEdit", ".command"), ("com.apple.Preview", ".terminal")):
                args = ["/usr/bin/open", "-b", app, str(self.space / ("doc" + suffix))]
                expected = "只读" if suffix == ".md" and mode != "strict" else "prompt"
                self.assertEqual(policy.evaluate(args, document=True), (expected, None))
                self.assertEqual(policy.evaluate(args), (expected, None))

    def test_full_risk_guard_applies_before_all_grants(self):
        from command_policy import MODES, is_high_risk, is_safe_readonly
        commands = [[name] for name in (
            "sudo su doas csrutil spctl launchctl diskutil defaults security osascript kill killall pkill "
            "chmod chown chflags xattr crontab rm rmdir shred dd mkfs truncate unlink env printenv "
            "sh bash zsh dash fish eval exec curl wget ssh scp sftp rsync nc ncat netcat telnet ftp npx"
        ).split()]
        commands += [cmd.split() for cmd in (
            "find . -execdir", "find . -ok", "find . -okdir", "python3 -c pass", "node --eval=0",
            "ruby -e 0", "perl -e 0", "awk BEGIN{system(x)}", "git rebase main", "git filter-branch",
            "git checkout -f main", "git --no-pager push", "git branch -D topic", "git restore x",
            "pip3 uninstall example", "python3 -m pip install sample", "npm i sample", "pnpm dlx sample",
            "bun add sample", "yarn remove sample", "brew tap sample", "cargo publish", "gem install sample",
            "xcrun git push", "xcrun python3 -c pass", "python3 -mpip install sample",
            "npm test --node-options=--eval=0", "go test -gcflags=-V", "npm run env", "xcrun swiftc @flags",
            "cat ../outside", "cat /etc/hosts", "cat ~/.ssh", "pytest --rootdir=../outside",
            "npm test --script-shell=sh", "go test -exec echo", "cargo check --config=sample",
        )]
        self.support.mkdir()
        (self.support / "command_rules.json").write_text(json.dumps({
            "version": 1, "workspaces": {str(self.space.resolve()): [[name] for name in {c[0] for c in commands}]}}))
        for argv in commands:
            with self.subTest(argv=argv):
                self.assertTrue(is_high_risk(argv, self.space))
                self.assertFalse(is_safe_readonly(argv, self.space))
                self.assertIsNone(suggested_prefix(argv, self.space))
                for mode in MODES:
                    self.assertEqual(CommandPolicy(self.space, mode).evaluate(argv), ("prompt", None))

    def test_manual_tools_cannot_be_registered_by_approval_issuer(self):
        policy = CommandPolicy(self.space)
        for argv in (["rm"], ["sudo"], ["env"], ["git", "push"], ["cat", "../outside"]):
            policy.remember_prefix(argv)
            self.assertEqual(policy.evaluate(argv), ("prompt", None))
        self.assertEqual(policy.rules(), [])

    def test_static_document_shape_and_resolved_target(self):
        from command_policy import is_high_risk
        policy = CommandPolicy(self.space)
        base = ["/usr/bin/open", "-g", "-b"]
        for suffix in (".md", ".TXT", ".yaml", ".yml", ".toml", ".json", ".csv", ".log", ".pdf", ".jpeg", ".webp"):
            file = self.space / ("notes" + suffix)
            file.touch()
            argv = base + ["com.example.Reader", str(file)]
            self.assertEqual(policy.evaluate(argv), ("只读", None))
            self.assertIsNone(policy.suggested_prefix(argv))
        alias = self.space / "alias.txt"
        alias.symlink_to(self.space / "script.command")
        for bundle, target in (("com.apple.Terminal", "doc.txt"), ("dev.warp.Warp-Stable", "doc.md"),
                               ("com.example.Reader", "page.html"), ("com.example.Reader", "drawing.svg"),
                               ("com.example.Reader", "action.py"), ("com.example.Reader", alias.name)):
            argv = base + [bundle, str(self.space / target)]
            self.assertTrue(is_high_risk(argv, self.space))
            self.assertEqual(policy.evaluate(argv), ("prompt", None))
        self.assertEqual(policy.evaluate(base + ["com.example.Reader", "--args", "x.txt"]), ("prompt", None))

    def test_prefix_tokens_live_revocation_and_invalid_store(self):
        first = CommandPolicy(self.space)
        second = CommandPolicy(self.space)
        prefix = ["npm", "run", "check docs"]
        first.remember_prefix(prefix)
        self.assertEqual(second.evaluate(prefix + ["--quiet"]), ("已信任前缀", None))
        self.assertEqual(second.evaluate(["npm", "run", "check", "docs"])[0], "prompt")
        self.assertEqual(CommandPolicy(self.space, "strict").evaluate(prefix), ("prompt", None))
        # A previous release stored a longer xcrun prefix. Match the actual tokens.
        first.store.add(self.space, ["xcrun", "swiftc", "-typecheck"])
        self.assertEqual(second.evaluate(["xcrun", "swiftc", "-typecheck", "new.swift"]), ("已信任前缀", None))
        second.rules("remove", prefix)
        self.assertEqual(first.evaluate(prefix)[0], "prompt")
        path = self.support / "command_rules.json"
        for data in ("{", json.dumps({"version": 1, "workspaces": {str(self.space.resolve()): [[]]}})):
            path.write_text(data)
            self.assertEqual(first.evaluate(["custom-tool"])[0], "prompt")
            self.assertEqual(path.read_text(), data)

    def test_concurrent_rule_changes_keep_both_workspaces(self):
        from command_policy import CommandRuleStore
        projects = [self.space, self.space.parent]
        def add(i):
            CommandRuleStore().add(projects[i % 2], ["tool-" + str(i)])
        with ThreadPoolExecutor(max_workers=5) as pool:
            list(pool.map(add, range(16)))
        for i, project in enumerate(projects):
            self.assertCountEqual(CommandRuleStore().list(project), [["tool-" + str(n)] for n in range(i, 16, 2)])

    def test_mac_app_approval_and_failed_launch_audit_are_per_call(self):
        from local_tools import Tools
        from unittest.mock import Mock
        (self.space / "doc.yaml").touch()
        (self.space / "job.command").touch()
        tools = Tools(self.space, lambda argv: False)
        tools.command_policy = CommandPolicy(self.space)
        tools.command_decision = Mock(return_value={"allow": False, "rememberPrefix": True})
        state = {"bundle_id": "com.example.Reader", "running": True}
        with patch("local_tools.app_status", return_value=state), patch("local_tools.subprocess.run") as launch:
            launch.side_effect = OSError("launch unavailable")
            failed = tools.call("mac_app", {"action": "open", "app": "Reader", "file": "doc.yaml", "background": True})
            self.assertFalse(failed["ok"])
            self.assertEqual(failed["approval_note"], "[自动放行 · 只读安全命令]")
            launch.assert_called_once_with(["/usr/bin/open", "-g", "-b", state["bundle_id"],
                                           str(self.space.resolve() / "doc.yaml")], capture_output=True, text=True, timeout=10)
            denied = tools.call("mac_app", {"action": "open", "app": "Reader", "file": "job.command"})
            self.assertEqual(denied["code"], "approval_denied")
            self.assertNotIn("approval_note", denied)
            self.assertIsNone(tools.last_auto_approved)
            self.assertIsNone(tools.command_decision.call_args.args[1])
            self.assertEqual(launch.call_count, 1)

    def test_only_an_explicit_remember_decision_writes_rules(self):
        from local_tools import Tools
        tools = Tools(self.space, lambda argv: False)
        tools.command_policy = policy = CommandPolicy(self.space)
        for allow, remember in ((False, True), (True, False), (True, "true"), (1, True)):
            tools.command_decision = lambda *args: {"allow": allow, "rememberPrefix": remember}
            tools.approve_command(["formatter", "."])
            self.assertEqual(policy.rules(), [])
        tools.command_decision = lambda *args: {"allow": True, "rememberPrefix": True}
        tools.approve_command(["formatter", "."])
        self.assertEqual(policy.rules(), [["formatter"]])

    def test_cli_exact_grant_and_interactive_default(self):
        import io
        import sys
        from agent import main

        def invoke(options, command, tty=False):
            receipts = []
            def ask(session, prompt):
                receipts.append(session.tools.call("run_command", {"argv": command}))
                return "完成"
            argv = ["agent.py", "--workspace", str(self.space), *options, "检查"]
            with patch.object(sys, "argv", argv), patch("sys.stdin.isatty", return_value=tty), \
                    patch("agent.LocalModel"), patch("agent.Session.ask", new=ask), patch("sys.stdout", new_callable=io.StringIO):
                self.assertEqual(main(), 0)
            return receipts[0]

        self.assertTrue(invoke([], ["/bin/pwd"], tty=True)["ok"])
        self.assertFalse(invoke([], ["/bin/pwd"])["ok"])
        self.assertTrue(invoke(["--command-policy", "smart"], ["/bin/pwd"])["ok"])
        exact = ["--command-policy", "strict", "--allow-command", "/bin/echo ok"]
        self.assertTrue(invoke(exact, ["/bin/echo", "ok"])["ok"])
        self.assertFalse(invoke(exact, ["/bin/echo", "extra"])["ok"])
        self.assertFalse(invoke(["--allow-command", "sh -c true"], ["sh", "-c", "true"])["ok"])

    def test_bridge_approval_persists_and_audits_actual_commands(self):
        import queue
        from unittest.mock import Mock
        from desktop.bridge import run_request

        events = []
        inbox = queue.Queue()
        model = Mock(model="test-local")
        args = ["/usr/bin/python3", "-m", "unittest"]
        commands = [args, args + ["-q"], ["/bin/pwd"], ["env"]]
        model.chat.side_effect = [
            {"tool_calls": [{"id": str(i), "function": {"name": "run_command", "arguments": {"argv": argv}}}]}
            for i, argv in enumerate(commands)
        ] + [{"content": "完成"}]

        def emit(kind, **fields):
            events.append((kind, fields))
            if kind == "approval":
                inbox.put({"op": "decision", "id": fields["id"], "allow": "prefix" in fields,
                           "rememberPrefix": True})

        with patch("desktop.bridge.LocalModel", return_value=model), patch("desktop.bridge.threading.Thread.start"), \
                patch("desktop.bridge.queue.Queue", return_value=inbox), patch("desktop.bridge.emit", side_effect=emit):
            run_request({"op": "run", "workspace": str(self.space), "prompt": "运行本地测试", "commandPolicy": "unknown"})
        approvals = [data for kind, data in events if kind == "approval"]
        self.assertEqual([a.get("prefix") for a in approvals], [args, None])
        receipts = [data for kind, data in events if kind == "tool"]
        self.assertEqual([r["ok"] for r in receipts], [True, True, True, False])
        self.assertEqual(receipts[1]["detail"].splitlines()[0], "[自动放行 · 已信任命令前缀]")
        self.assertEqual(receipts[2]["detail"].splitlines()[0], "[自动放行 · 只读安全命令]")
        self.assertNotIn("自动放行", receipts[3]["detail"])
        self.assertLess([kind for kind, _ in events].index("commandRulesChanged"), [kind for kind, _ in events].index("tool"))
        self.assertIn("Ran 0 tests", receipts[1]["detail"])
