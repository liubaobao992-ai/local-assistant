"""Move the verified unified app into the current user's Applications folder."""
from datetime import datetime
from pathlib import Path
import os
import plistlib
import subprocess
import tempfile
from build import NAME, IDENTITY, PRODUCT, PROJECT, run

def validate(bundle):
    if bundle.is_symlink() or not bundle.is_dir():
        raise ValueError(f"不是普通应用程序目录，已保留 {bundle}")
    info=plistlib.loads((bundle/"Contents/Info.plist").read_bytes())
    if info["CFBundleIdentifier"]!=IDENTITY or info["CFBundleExecutable"]!=NAME:
        raise ValueError(f"应用标识不符，已保留 {bundle}")
    run("/usr/bin/codesign","--verify","--deep","--strict",bundle)

def install():
    source=PRODUCT/(NAME+".app")
    target=Path.home()/"Applications"/source.name
    validate(source)
    target.parent.mkdir(exist_ok=True)
    if source.stat().st_dev!=target.parent.stat().st_dev:
        raise ValueError("请在个人应用程序所在磁盘构建。")
    if target.is_symlink():raise ValueError("安装目标是链接，已保留。")
    if target.exists():
        validate(target)
        running=subprocess.check_output(["/bin/ps","-axo","comm="],text=True)
        if any(line.strip().startswith(str(target)+"/Contents/MacOS/") for line in running.splitlines()):
            raise RuntimeError("请先退出正在运行的本地助手。")
        store=PROJECT/"build/.rollback"
        store.mkdir(exist_ok=True,parents=True)
        archive=store/("recovery-"+datetime.now().strftime("%Y%m%d-%H%M%S-%f")+".zip")
        run("/usr/bin/ditto","-c","-k","--keepParent",target,archive)
        run("/usr/bin/unzip","-tq",archive)
    # Both renames stay on the same volume. No user profile is moved or changed.
    with tempfile.TemporaryDirectory(dir=PRODUCT) as tmp:
        old=Path(tmp)/"previous.bundle"
        if target.exists():target.rename(old)
        try:
            source.rename(target)
            validate(target)
        except BaseException:
            if target.exists() and not source.exists():target.rename(source)
            if old.exists():old.rename(target)
            raise
    print(target)

if __name__=="__main__":install()
