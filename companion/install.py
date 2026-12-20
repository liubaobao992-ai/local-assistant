"""Install the development build on one explicitly selected, paired iPhone."""
import argparse
import datetime
import json
from pathlib import Path
import plistlib
import re
import subprocess
import tempfile


BUNDLE_ID = "local.qwen.agent.companion"
COMPANION = Path(__file__).resolve().parent


def marketing_version():
    # Follow the Xcode project so the package name never goes stale.
    try:
        text = (COMPANION / "LocalAgent.xcodeproj/project.pbxproj").read_text("utf-8")
    except OSError:
        return None
    found = re.search(r"MARKETING_VERSION = ([0-9][0-9A-Za-z.\-]*);", text)
    return found.group(1) if found else None


PACKAGE = COMPANION.parent / f"build/本地助手-{marketing_version() or '1.8'}-iPhone-AppleWatch.ipa"


def eligible_phones(devices):
    phones = []
    for device in devices:
        hardware = device.get("hardwareProperties", {})
        link = device.get("connectionProperties", {})
        if (hardware.get("reality") == "physical" and hardware.get("deviceType") == "iPhone"
                and link.get("pairingState") == "paired" and link.get("tunnelState") == "connected"
                and device.get("identifier") and hardware.get("udid")):
            phones.append(device)
    return phones


def select_phone(phones, choice):
    return next((phone for i, phone in enumerate(phones, 1) if str(i) == choice.strip()), None)


def profile_allows(profile, phone):
    expires = profile["ExpirationDate"]
    now = datetime.datetime.now(datetime.timezone.utc)
    if expires.tzinfo is None:
        now = now.replace(tzinfo=None)
    return (expires > now
            and phone["hardwareProperties"]["udid"] in profile.get("ProvisionedDevices", []))


def run(*args):
    return subprocess.check_output(args, stderr=subprocess.PIPE, timeout=120)


def devicectl(*args):
    result = json.loads(run("/usr/bin/xcrun", "devicectl", *args, "--json-output", "-"))
    return result["result"]


def unpack(folder):
    run("/usr/bin/ditto", "-x", "-k", str(PACKAGE), folder)
    phone = Path(folder) / "Payload/LocalAgent.app"
    watch = phone / "Watch/LocalAgentWatch.app"
    for bundle, suffix in ((phone, ""), (watch, ".watchkitapp")):
        run("/usr/bin/codesign", "--verify", "--strict", str(bundle))
        info = plistlib.loads((bundle / "Info.plist").read_bytes())
        if (info.get("CFBundleIdentifier") != BUNDLE_ID + suffix
                or suffix and info.get("WKCompanionAppBundleIdentifier") != BUNDLE_ID):
            raise ValueError("应用标识不一致")
    profile = plistlib.loads(run("/usr/bin/security", "cms", "-D", "-i", str(phone / "embedded.mobileprovision")))
    return phone, profile


def main():
    parser = argparse.ArgumentParser(description="安装本地助手到已配对的 iPhone")
    parser.add_argument("--check", action="store_true", help="只检查安装包和连接状态")
    args = parser.parse_args()
    if not PACKAGE.is_file():
        raise SystemExit(f"找不到安装包 {PACKAGE.name}。请在 Xcode 中 Product › Archive，再用 Distribute App › Development 导出 .ipa 到 build/ 并保持此文件名。")
    with tempfile.TemporaryDirectory(prefix="LocalAgent-install-") as folder:
        app, profile = unpack(folder)
        print("已验证 iPhone 和 Apple Watch 应用签名。")
        phones = eligible_phones(devicectl("list", "devices", "--timeout", "10")["devices"])
        if not phones:
            print("暂未连接 iPhone。请解锁已配对的 iPhone，确认它在 Xcode 的设备窗口中可用后重试。")
            return
        if args.check:
            print(f"已连接 {len(phones)} 部 iPhone，当前签名覆盖 {sum(profile_allows(profile, p) for p in phones)} 部。")
            return
        for index, phone in enumerate(phones, 1):
            name = phone.get("deviceProperties", {}).get("name", "iPhone")
            model = phone["hardwareProperties"].get("marketingName", "")
            print(index, "".join(c for c in name if c.isprintable()), model)
        phone = select_phone(phones, input("输入要安装的 iPhone 编号，直接回车取消  "))
        if not phone:
            print("已取消安装。")
            return
        if not profile_allows(profile, phone):
            raise SystemExit("当前签名已过期或未覆盖这部 iPhone。请在 Xcode 选定开发团队和目标设备后运行工程。")
        device = phone["identifier"]
        devicectl("device", "install", "app", "--device", device, str(app))
        apps = devicectl("device", "info", "apps", "--device", device, "--bundle-id", BUNDLE_ID)["apps"]
        if not any(item.get("bundleIdentifier") == BUNDLE_ID for item in apps):
            raise SystemExit("未能在设备上确认安装结果。请在 iPhone 主屏幕检查「本地助手」。")
        print("iPhone 上已找到本地助手。请在 iPhone 的 Watch App 中确认手表端已安装。")
        print("在 Mac 打开「任务面板」→「远程」，开启连接，用 iPhone 相机扫描二维码。")


if __name__ == "__main__":
    try:
        main()
    except (EOFError, KeyboardInterrupt):
        raise SystemExit("已取消。")
    except (OSError, subprocess.SubprocessError, ValueError, KeyError, plistlib.InvalidFileException):
        raise SystemExit("未能完成检查或确认安装。请检查 Xcode、签名和设备上的开发者模式。")
