"""Adaptive and user-selected low-memory transport for a local Studio chat.

Only use the already running user's Sushi binary and the exact local model it
advertises. Neither a renderer nor a model can supply an address, executable,
model path, CLI option or API credential. The default server is left alone.
"""
import hashlib
import http.client
import json
import os
from pathlib import Path
import pwd
import re
from contextlib import contextmanager
import secrets
import signal
import socket
import stat
import subprocess
import sys
import tempfile
import time
import unicodedata

UNAVAILABLE = "本聊天的省内存服务已断开。请在本机模型中关闭后重新开启。"


def channel(base, chat):
    name = unicodedata.normalize("NFC", str(Path(base) / chat))
    return Path(os.environ["STUDIO_MEMORY_DIR"]) / hashlib.sha256(name.encode()).hexdigest()[:32]


def checked(reply):
    if (not isinstance(reply, dict) or set(reply) != {"port", "key"} or
            type(reply["port"]) is not int or not 1024 <= reply["port"] <= 65535 or
            not isinstance(reply["key"], str) or not re.fullmatch("[0-9a-f]{64}", reply["key"])):
        raise ValueError(UNAVAILABLE)
    return {"STUDIO_SUSHI_PORT":str(reply["port"]), "STUDIO_SUSHI_SESSION":reply["key"]}


def chat_environment(base, chat):
    """Recheck at each send. Existing ACP sessions need no restart."""
    if not chat or not os.getenv("STUDIO_MEMORY_DIR") or "STUDIO_SUSHI_PORT" in os.environ:
        return {}
    path = channel(base, chat)
    try:
        entry = path.lstat()
    except FileNotFoundError:
        return {}
    try:
        folder = path.parent.lstat()
        if (not stat.S_ISDIR(folder.st_mode) or not stat.S_ISSOCK(entry.st_mode) or
                folder.st_mode & 0o077 or folder.st_uid != os.getuid() or entry.st_uid != os.getuid()):
            raise ValueError(UNAVAILABLE)
        with socket.socket(socket.AF_UNIX) as conn:
            conn.settimeout(2)
            conn.connect(str(path))
            data = conn.makefile("rb").read(512)
        return checked(json.loads(data))
    except (OSError, ValueError) as exc:
        raise ValueError(UNAVAILABLE) from exc


def installation(home, binary, rows):
    root = home / ".sushi"
    if (binary.name != "sushi" or binary.parent.parent != root / "runtime" or
            not re.fullmatch(r"v\d+\.\d+\.\d+", binary.parent.name) or not os.access(binary, os.X_OK)
            or not isinstance(rows,list) or len(rows) != 1 or not isinstance(rows[0],dict)):
        raise ValueError()
    model = rows[0].get("id")
    if (not isinstance(model, str) or not re.fullmatch(r"[\w-][\w.-]{0,80}/[\w-][\w.-]{0,160}", model)
            or rows[0].get("meta",{}).get("is_moe") is not True):
        raise ValueError()
    models = root / "models"
    config = models / model / "config.json"
    if not config.is_file() or not binary.is_file():
        raise ValueError()
    for leaf in [config, binary]:
        while leaf != home:
            info = leaf.lstat()
            if stat.S_ISLNK(info.st_mode) or info.st_uid != os.getuid() or info.st_mode & 0o022:
                raise ValueError()
            leaf = leaf.parent
    return binary, models, model


def listener(port):
    result = subprocess.run(["/usr/sbin/lsof", "-nP", "-a", "-t",
        "-iTCP@127.0.0.1:" + str(port), "-sTCP:LISTEN"], capture_output=True, timeout=3)
    return int(result.stdout.strip())


def catalog(port, key=None):
    conn = http.client.HTTPConnection("127.0.0.1", port, timeout=3)
    try:
        conn.request("GET", "/v1/models", headers={"Authorization":"Bearer " + key} if key else {})
        result = conn.getresponse()
        if result.status != 200:
            raise ValueError()
        return json.loads(result.read(256 * 1024))["data"]
    finally:
        conn.close()


def verified_service():
    """Resolve a single model and the executable that still owns the port."""
    pid = listener(12346)
    path = subprocess.check_output(["/bin/ps", "-ww", "-p", str(pid), "-o", "comm="], timeout=2)
    rows = catalog(12346)
    service = installation(Path(pwd.getpwuid(os.getuid()).pw_dir), Path(os.fsdecode(path).strip()), rows)
    if listener(12346) != pid:
        raise ValueError()
    return service, rows[0]


def installed():
    return verified_service()[0]



GIB = 1 << 30
LOW_HEADROOM = "当前可用内存过低，本轮没有调用模型。请等其他任务结束后再试，或在「模型与权限」中选择较小的本机模型。"
AUTO_LOST = "本机模型准备中断。请在「模型与权限」检查连接后重试。本轮不会自动重发。"


def read_pages(report, physical, pressure):
    """Free and file-backed pages overlap other vm_stat counters. Never sum inactive twice."""
    size = re.search(r"page size of (\d+) bytes",report)
    if not size or int(size[1]) not in (4096,16384,65536) or not 0 < physical <= 32768*GIB:
        raise ValueError()
    def pages(label):
        count = re.search("^"+re.escape(label)+r":\s+(\d+)\.?\s*$",report,re.M)
        if not count or int(count[1])*int(size[1])>physical:
            raise ValueError()
        return int(count[1])*int(size[1])
    file_cache=pages("File-backed pages")
    # Inactive and file-backed are not disjoint. Use the smaller counter as
    # an upper bound on reclaimable cache, never add either to the other.
    inactive=re.search(r"^Pages inactive:\s+(\d+)\.?\s*$",report,re.M)
    if inactive:file_cache=min(file_cache,int(inactive[1])*int(size[1]))
    return dict(physical=physical, free=pages("Pages free"), pressure=pressure,
                wired=pages("Pages wired down"), file_cache=file_cache)


def hardware():
    def get(*args):
        return subprocess.check_output(args,timeout=2,text=True,env={"LC_ALL":"C"},stderr=subprocess.DEVNULL)
    physical,pressure=map(int,get('/usr/sbin/sysctl','-n','hw.memsize',
                                'kern.memorystatus_vm_pressure_level').split())
    return read_pages(get('/usr/bin/vm_stat'),physical,pressure)


def advice(row, memory):
    """Choose an existing local transport before inference, not after a timeout.

    This is an admission estimate, not a claim that every pack will fit.
    The weights budget includes the trunk and expert cache. Context and
    prefill are separate allocations in Sushi. Keep a system reserve too.
    """
    ram, free = memory['physical'], memory['free']
    pressure = memory['pressure']
    # Limit the reclaim estimate. Apple counts much of inactive memory as
    # pageable, but using it all would force other programs into swap.
    cache = memory['file_cache']
    reclaim = (min(cache//2,ram//8,12*GIB) if pressure in (0,1)
               else min(cache//8,GIB) if pressure==2 else 0)
    available = max(0,min(ram-memory['wired'], free+reclaim))
    amount = max(0,available//GIB)
    report = dict(model=row['id'],route='native',ram=ram//GIB,available=amount,
                  pressure=pressure,budget=0,loaded=False)
    if (row.get('loaded') is True or row.get('state') in ('loading','loaded','ready','running')
            or type(row.get('bytes_resident')) is int and row['bytes_resident']>0):
        report['loaded']=row.get('loaded') is True or row.get('state') in ('ready','loaded')
        return report
    sizes = [row.get(k) for k in ('bytes_total','bytes_on_disk')]
    weights = max([n for n in sizes if type(n) is int and n > 0] or [0])
    if (not weights or not row.get('meta',{}).get('is_moe') or
            row.get('state') not in (None,'unloaded','idle','evicted') or
            row.get('loaded') is not False and not row.get('state')):
        return report
    headroom = max(2*GIB,min(5*GIB,ram//16))
    if pressure in (0,1) and weights+headroom<=available and weights<ram*3//4:
        return report
    if pressure not in (0,1,2) or available<9*GIB or ram<12*GIB:
        return {**report,'route':'pressure'}
    # Always leave room for macOS. On a warning avoid filling a newly
    # reclaimed cache. A warm worker is retained separately by the host.
    limit = 8 if pressure==2 else min(24,max(7,ram*3//(5*GIB)))
    budget = max(7,min(limit,(free+reclaim//2-2*GIB)//GIB,amount-2))
    if weights <= 7*GIB and weights+2*GIB<=available:return report
    return {**report,'route':'compact','budget':budget}


def assessment():
    """Only advise for an unambiguous, verified Mac installation."""
    _, row = verified_service()
    return advice(row,hardware())


def automatic():
    # Re-sample just before launch, independently of the host's earlier
    # --assess. Avoid another identical process/catalog walk in this child.
    (binary, models, model), row = verified_service()
    profile = advice(row, hardware())
    if profile['model'] != model or profile['route'] != 'compact':
        print(json.dumps(dict(hold=profile['route'] if profile['model']==model else 'unavailable')))
    else:
        run(binary, models, model, profile['budget'])


@contextmanager
def auto_environment(base, chat, model):
    """The private pipe stays open as a lease until the actual worker exits.

    It carries only a one-way scope digest and a local model id. The app can
    supply its ephemeral port, never a URL, executable or arbitrary options.
    """
    if not chat or not model or 'STUDIO_SUSHI_PORT' in os.environ or not os.getenv('STUDIO_MEMORY_DIR'):
        yield {}
        return
    folder=Path(os.environ['STUDIO_MEMORY_DIR'])
    path=folder/'automatic'
    try:
        node=path.lstat()
    except FileNotFoundError:
        yield {}
        return
    info=folder.lstat()
    if (not stat.S_ISSOCK(node.st_mode) or not stat.S_ISDIR(info.st_mode) or info.st_mode&0o077
            or node.st_uid!=os.getuid() or info.st_uid!=os.getuid()):
        raise ValueError(AUTO_LOST)
    with socket.socket(socket.AF_UNIX) as conn:
        try:
            conn.settimeout(29)
            conn.connect(str(path))
            scope = channel(base,chat).name if base is not None else chat
            if not re.fullmatch('[0-9a-f]{32}',scope):
                raise ValueError()
            request=dict(scope=scope,model=model)
            conn.sendall(json.dumps(request,ensure_ascii=False).encode('utf-8')+b'\n')
            with conn.makefile("rb") as incoming:
                packet=json.loads(incoming.readline(512))
        except (ValueError,OSError):
            raise ValueError(AUTO_LOST) from None
        if packet=={'hold':'pressure'}:raise ValueError(LOW_HEADROOM)
        if packet=={}:
            yield {}
            return
        try: transport=checked(packet)
        except ValueError:raise ValueError(AUTO_LOST) from None
        yield transport

@contextmanager
def worker_route(name):
    """For text-only proposal and side-question processes, before agent import."""
    scope=os.environ.pop('STUDIO_MEMORY_SCOPE',None) if name=='auto' else None
    with auto_environment(None,scope,'auto') as env:
        os.environ.update(env)
        try:
            yield
        finally:
            for key in env:os.environ.pop(key,None)


def compact_budget():
    """Size only the requested temporary expert cache. Never evict other jobs."""
    try:
        report = subprocess.check_output(["/usr/bin/vm_stat"], text=True, timeout=2,
                                         env={"LC_ALL":"C"}, stderr=subprocess.DEVNULL)
        size = re.search(r"page size of (\d+) bytes", report)
        pages = re.search(r"^Pages free:\s+(\d+)\.?\s*$", report, re.M)
        if size and pages:
            free = int(size[1])*int(pages[1])//(1 << 30)
            # Keep room for context and prefill. 7 GiB is the tested lower
            # profile for the local MoE, not a guarantee that it will fit.
            return str(max(7, min(16, free-2)))
    except (OSError, subprocess.SubprocessError, ValueError):
        pass
    return "10"


def run(binary, models, model, budget=None):
    import select
    secret = secrets.token_hex(32)
    with socket.socket() as reservation:
        reservation.bind(("127.0.0.1",0))
        port = reservation.getsockname()[1]
    with tempfile.TemporaryDirectory(prefix="studio-text-") as home:
        args = [str(binary), "--serve", "--no-update-check", "--model-dir", str(models),
            "--host", "127.0.0.1", "--port", str(port), "--max-concurrent", "1",
            "--ctx-size", "16384", "--no-vision", "--no-mtp", "--ssd-budget-gb", str(budget or compact_budget()),
            "--max-resident-models", "1", "--idle-evict-secs", "120",
            "--no-prevent-sleep", "--log-file", "off",
            "--api-key-env", "STUDIO_LOCAL_SESSION", "--api-key-strict"]
        env = {"HOME":home, "PATH":"/usr/bin:/bin", "LANG":"en_US.UTF-8",
               "STUDIO_LOCAL_SESSION":secret, "HF_HUB_OFFLINE":"1",
               "SUSHI_PREFIX_CACHE_DIR":os.path.join(home,"cache")}
        child = subprocess.Popen(args, env=env, cwd=home, stdin=subprocess.DEVNULL,
                                 stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        try:
            until = time.monotonic() + 20
            while time.monotonic() < until and child.poll() is None:
                if select.select([sys.stdin],[],[],0.2)[0]:
                    return
                try:
                    owner = listener(port)
                except (ValueError, OSError, subprocess.SubprocessError):
                    continue
                if owner != child.pid:
                    raise ValueError()
                rows = catalog(port, secret)
                if len(rows) != 1 or rows[0].get("id") != model:
                    raise ValueError()
                # One private pipe to Electron. No credentials on disk,
                # in the renderer, in process arguments or in logs.
                print(json.dumps(dict(port=port,key=secret,model=model,budget=int(args[args.index('--ssd-budget-gb')+1]))),flush=True)
                while child.poll() is None and not select.select([sys.stdin],[],[],0.45)[0]:
                    pass
                return
        finally:
            if child.poll() is None:
                child.terminate()
                try:
                    child.wait(timeout=6)
                except subprocess.TimeoutExpired:
                    child.kill()
                    child.wait()


def finish(*_):
    raise SystemExit()


if __name__ == "__main__":
    try:
        signal.signal(signal.SIGTERM,finish)
        signal.signal(signal.SIGINT,finish)
        if sys.argv[1:]==["--assess"]:
            print(json.dumps(assessment()))
            sys.exit(0)
        if sys.argv[1:] == ["--automatic"]:
            automatic()
        elif sys.argv[1:] == ["--check"]:
            print(json.dumps({"model":installed()[2]}))
        elif sys.argv[1:] == ["--run"]:
            run(*installed())
        else:
            raise ValueError()
    except Exception:
        sys.exit(1)
