"""Run opt-in UI checks on a dedicated iPhone simulator and a loopback Mac fixture."""

import argparse
import os
from pathlib import Path
import plistlib
import subprocess
import sys
import tempfile
import threading
import time
from urllib.parse import urlencode
import uuid

COMPANION = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(COMPANION.parent / "desktop"))
import remote_server

GROUP = "11111111-1111-4111-8111-111111111111"
ACTIVE = "22222222-2222-4222-8222-222222222222"
NEW = "33333333-3333-4333-8333-333333333333"


class Fixture(remote_server.Desktop):
    def __init__(self, profile):
        super().__init__(profile)
        self.revoke_on_read = False
        self.selected = None
        self.decisions = []
        self.messages = []
        self.requests = [
            dict(id="a1", chat=GROUP, speaker="小林", command="python3 -m unittest discover -v",
                 question="运行项目测试，确认本次修改是否通过。"),
            dict(id="a2", chat=GROUP, speaker="小周", command="ls -la Tests", question="查看测试目录"),
        ]
        self.history = {
            GROUP: [
                dict(speaker="我", text="帮我检查一下刚才修改的测试。", kind="user"),
                dict(speaker="小周", text="我已经整理了改动，下一步需要核对测试结果。", kind="reply"),
                dict(speaker="小周", text="交给小林 · 检查测试结果", kind="handoff"),
            ],
            ACTIVE: [dict(speaker="我", text="校对目录", kind="user")], NEW: [],
        }
        self.chats = [dict(id=GROUP, title="开发小组", kind="群聊", project="本地助手", speaker="小林",
                           summary="核对单元测试和修改记录。", state="waiting", turn=str(uuid.uuid4())),
                      dict(id=ACTIVE, title="小林 · 校对目录", kind="私聊", project="本地助手", speaker="小林",
                           summary="校对目录", state="working", turn=str(uuid.uuid4()))]

    def dispatch(self, device, method, path, body):
        if path == "/v1/state":
            result = dict(model="本地助手界面测试", connected=True, chats=self.chats, canFocus=True, selected=self.selected,
                          running=ACTIVE, recipients=[dict(id="group/member", name="小林", source="开发小组",
                                                           role="复核改动", chat=ACTIVE, sessionCount="1")],
                          usage=dict(input=1268, output=341, calls=3, measurable=True))
            if self.requests:
                result.update(approval=self.requests[0], running=GROUP)
            return 200, result
        if path.startswith("/v1/chats/"):
            chat = path.split("/")[-1]
            if self.revoke_on_read and chat == GROUP:
                self.revoke_on_read = False
                threading.Timer(2, self.revoke).start()
            title = next(item["title"] for item in self.chats if item["id"] == chat)
            return 200, dict(id=chat, title=title, messages=self.history[chat])
        if path == "/v1/focus":
            assert body == dict(chat=GROUP)
            self.selected = GROUP
            return 200, dict(ok=True, chat=GROUP)
        if path == "/v1/decision":
            expected = self.requests.pop(0)
            assert body == dict(id=expected["id"], chat=GROUP, allow=expected["id"] == "a2")
            self.decisions.append(body["allow"])
            if not self.requests:
                self.chats[0]["state"] = "complete"
                self.chats[0].pop("turn")
            return 200, dict(ok=True)
        if path == "/v1/message":
            assert uuid.UUID(body["requestID"]).version == 4
            key = body.get("chat", NEW)
            self.messages.append((key, body["text"]))
            if key == NEW:
                assert "chat" not in body
                assert body.get("recipient") == "group/member"
                assert body.get("newSession") is True
                self.chats.insert(0, dict(id=NEW, title="新任务", kind="私聊", state="complete",
                                          project="本地助手", summary="收到"))
            else:
                assert key != ACTIVE and "newSession" not in body
            self.history[key].append(dict(speaker="我", kind="user", text=body["text"]))
            return 200, dict(ok=True, chat=key)
        return 404, dict(error="意外请求")


def test(runfile, device, name, link=None, watch=False):
    platform = "watchOS" if watch else "iOS"
    suite = "LocalAgentWatchUITests/WatchUITests" if watch else "LocalAgentUITests/CompanionUITests"
    command = ["xcodebuild", "test-without-building", "-xctestrun", str(runfile),
               "-destination", f"platform={platform} Simulator,id={device}", "-parallel-testing-enabled", "NO",
               "-only-testing:" + suite + "/" + name]
    if link is not None:
        subprocess.run(["xcrun", "simctl", "terminate", device, "local.qwen.agent.companion"],
                       stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    with subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.STDOUT, text=True) as process:
        if link is not None:
            # Wait for the app itself. xcodebuild's console output can arrive
            # several seconds late when stdout is redirected.
            for _ in range(80):
                services = subprocess.check_output(
                    ["xcrun", "simctl", "spawn", device, "launchctl", "list"], text=True
                )
                if "UIKitApplication:local.qwen.agent.companion[" in services:
                    time.sleep(3)
                    delivered = subprocess.run(["xcrun", "simctl", "openurl", device, link],
                                               stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
                    if delivered.returncode:
                        raise RuntimeError("无法向模拟器传递临时配对链接")
                    break
                if process.poll() is not None:
                    break
                time.sleep(0.25)
        for line in process.stdout:
            if "Test Case " in line or "error:" in line or "xcresult" in line:
                print(line.rstrip(), flush=True)
        if process.wait() != 0:
            raise RuntimeError(name + " 失败")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("device", help="专用 iPhone 模拟器 UDID，此测试会更换该模拟器的配对")
    parser.add_argument("derived", type=Path, help="此项目 build-for-testing 使用的 DerivedData 目录")
    parser.add_argument("--watch-device", help="与测试 iPhone 配对的专用手表模拟器 UDID")
    parser.add_argument("--watch-derived", type=Path, help="LocalAgentWatch 方案的 build-for-testing 目录")
    args = parser.parse_args()
    if bool(args.watch_device) != bool(args.watch_derived):
        parser.error("--watch-device 和 --watch-derived 需要同时提供")
    products = args.derived / "Build/Products"
    definition = next(products.glob("LocalAgent_iphonesimulator*.xctestrun"))
    plan = plistlib.loads(definition.read_bytes())
    plan["LocalAgentUITests"]["EnvironmentVariables"].update(
        COMPANION_PAIR_TEST="1", COMPANION_FIXTURE_TEST="1"
    )
    runfile = products / "CompanionFixture.xctestrun"
    runfile.write_bytes(plistlib.dumps(plan))
    remote_server.emit = lambda *args, **kwargs: None
    with tempfile.TemporaryDirectory() as folder:
        profile = Path(folder)
        context, pin = remote_server.identity(profile)
        fixture = Fixture(profile)
        with remote_server.Server(("127.0.0.1", 0), context, fixture) as server:
            threading.Thread(target=server.serve_forever, daemon=True).start()
            try:
                test(runfile, args.device, "testInvalidLinkCannotPair")
                fixture.new_pairing()
                link = "localagent://pair?" + urlencode(dict(host="127.0.0.1", port=server.server_address[1],
                                                             pin=pin, code=fixture.code))
                test(runfile, args.device, "testPairLoopback", link)
                test(runfile, args.device, "testFixtureActions")
                assert fixture.decisions == [False, True]
                assert fixture.selected == GROUP
                assert fixture.messages == [(GROUP, "Check results"), (NEW, "New task")]
                if args.watch_device:
                    watch_products = args.watch_derived / "Build/Products"
                    watch_plan = plistlib.loads(next(watch_products.glob("LocalAgentWatch_*.xctestrun")).read_bytes())
                    watch_plan["LocalAgentWatchUITests"]["EnvironmentVariables"]["COMPANION_WATCH_RECIPIENT"] = "group/member"
                    watch_run = watch_products / "MultiSessionWatch.xctestrun"
                    watch_run.write_bytes(plistlib.dumps(watch_plan))
                    subprocess.run(["xcrun", "simctl", "launch", args.device, "local.qwen.agent.companion"], check=True)
                    test(watch_run, args.watch_device, "testMultiSessionRecipient", watch=True)
                fixture.revoke_on_read = True
                test(runfile, args.device, "testRevokedWhileReading")
                assert not fixture.devices
            finally:
                server.shutdown()


if __name__ == "__main__":
    os.umask(0o077)
    main()
