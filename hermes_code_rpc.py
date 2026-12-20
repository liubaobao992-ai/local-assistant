"""One authenticated local channel per script. Only the parent dispatches tools."""
import json
import os
from pathlib import Path
import secrets
import selectors
import signal
import socket
import subprocess
import tempfile
import threading
import time

from hermes_context import OutputBuffer

TIMEOUT = 25
MAX_CALLS = 30
MAX_FRAME = 4 * 1024 * 1024
READ = frozenset({"list_files", "read_file", "search_text", "read_spill", "session_search"})
WRITE = frozenset({"write_file", "edit_file"})

# No user code, file path or authentication data in argv. Preload useful standard
# modules before sealing the process. The kernel policy, not Python introspection
# restrictions, is the security boundary. Never fall back to an unrestricted exec.
_BOOTSTRAP = r'''
import ctypes, json, os, socket, sys, resource, signal
import collections, csv, datetime, decimal, difflib, fnmatch, functools, hashlib
import io, itertools, math, operator, pathlib, re, statistics, string, textwrap, time
import types, unicodedata, base64, bisect, heapq, pprint, random, ast, urllib.parse

def connect():
    address, token = sys.stdin.buffer.readline().split()
    sys.stdin.close()
    channel = socket.socket(socket.AF_UNIX)
    channel.connect(address)
    channel.sendall(token + b"\n")
    del token
    lib = ctypes.CDLL("/usr/lib/libsandbox.dylib")
    error = ctypes.c_char_p()
    if lib.sandbox_init(b"(version 1)(deny default)", 0, ctypes.byref(error)):
        raise RuntimeError("macOS sandbox unavailable")
    return channel

def main():
    # xcrun may inject SDK paths even with an explicitly clean parent environment.
    for key in list(os.environ):
        if key not in {"PATH", "LANG", "TMPDIR"}:
            del os.environ[key]
    os.environ["PATH"] = "/usr/bin:/bin"
    resource.setrlimit(resource.RLIMIT_CORE, (0, 0))
    resource.setrlimit(resource.RLIMIT_CPU, (25, 26))
    channel = connect()
    reader = channel.makefile("rb")
    config = json.loads(reader.readline())
    def bind(name):
        def call(**args):
            msg = json.dumps([name, args], ensure_ascii=False, allow_nan=False)
            channel.sendall(msg.encode() + b"\n")
            return json.loads(reader.readline())
        return call
    tools = types.SimpleNamespace(**{name:bind(name) for name in config["names"]})
    code = compile(config["code"], "<execute_code>", "exec")
    exec(code, {"__name__":"__main__", "tools":tools, "hermes_tools":tools})
main()
'''


def _signal(child, sig):
    if child.poll() is None:
        try:
            os.killpg(child.pid, sig)
        except ProcessLookupError:
            pass
        except PermissionError:
            # Darwin can report EPERM in the brief window after a process
            # group exits. Only ignore it if our own child has really exited.
            if child.poll() is None:
                raise


def _stop(child):
    _signal(child, signal.SIGTERM)
    try:
        child.wait(timeout=.5)
    except subprocess.TimeoutExpired:
        _signal(child, signal.SIGKILL)
        child.wait()


class ScriptControl:
    """Shared only by workers handling one desktop request."""
    def __init__(self):
        self.lock = threading.Lock()
        self.children = {}
        self.paused = False

    def register(self, child):
        with self.lock:
            self.children[child] = threading.Lock()
            if self.paused:
                _signal(child, signal.SIGSTOP)

    def stop(self, child):
        # Timeout, cancellation and the request's finally block can race.
        # Serialize termination per process, without blocking other workers.
        with self.lock:
            gate = self.children.get(child)
        if gate is not None:
            with gate:
                with self.lock:
                    if self.children.get(child) is not gate:
                        return
                _stop(child)
                with self.lock:
                    self.children.pop(child, None)

    def pause(self, paused):
        with self.lock:
            self.paused = paused
            for child in self.children:
                _signal(child, signal.SIGSTOP if paused else signal.SIGCONT)

    def close(self):
        with self.lock:
            running = list(self.children)
        for child in running:
            self.stop(child)


def _serve(child, listener, token, code, names, dispatch, checkpoint, deadline, output, errors):
    calls = 0
    authenticated = False
    incoming = bytearray()
    channel = None
    with selectors.DefaultSelector() as poll:
        poll.register(listener, selectors.EVENT_READ)
        poll.register(child.stdout, selectors.EVENT_READ)
        poll.register(child.stderr, selectors.EVENT_READ)
        try:
            while poll.get_map():
                checkpoint()
                if time.monotonic() >= deadline:
                    raise TimeoutError
                for key, _ in poll.select(.05):
                    source = key.fileobj
                    if source is listener:
                        channel, _ = listener.accept()
                        poll.unregister(listener)
                        listener.close()  # One authenticated connection, no reconnects.
                        poll.register(channel, selectors.EVENT_READ)
                        continue
                    data = os.read(key.fd, 65536)
                    if not data:
                        poll.unregister(source)
                        continue
                    if source is not channel:
                        (output if source is child.stdout else errors).feed(data)
                        continue
                    incoming.extend(data)
                    if len(incoming) > MAX_FRAME:
                        raise ValueError("RPC 请求过大")
                    if b"\n" not in data:
                        continue
                    if incoming.count(b"\n") != 1 or incoming[-1] != 10:
                        raise ValueError("RPC 请求格式无效")
                    if not authenticated:
                        if not secrets.compare_digest(incoming[:-1], token.encode()):
                            raise ValueError("RPC 身份验证失败")
                        authenticated = True
                        reply = {"names": sorted(names), "code": code}
                    else:
                        if calls >= MAX_CALLS:
                            return calls, "rpc_limit", f"工具编排最多调用 {MAX_CALLS} 次，脚本已中止"
                        request = json.loads(incoming)
                        if (not isinstance(request, list) or len(request) != 2 or
                                not isinstance(request[0], str) or request[0] not in names or
                                not isinstance(request[1], dict)):
                            raise ValueError("RPC 工具未授权或参数无效")
                        calls += 1
                        checkpoint()
                        if child.poll() is not None or time.monotonic() >= deadline:
                            raise TimeoutError
                        reply = dispatch(*request)
                    incoming.clear()
                    channel.settimeout(max(.01, deadline - time.monotonic()))
                    channel.sendall(json.dumps(reply, ensure_ascii=False).encode() + b"\n")
                if child.poll() is not None and listener.fileno() != -1:
                    poll.unregister(listener)
                    listener.close()
            child.wait(timeout=max(.01, deadline - time.monotonic()))
            if not authenticated:
                return calls, "sandbox_failed", "未能启动隔离的 Python 进程"
            return calls, None, None
        except (TimeoutError, socket.timeout, subprocess.TimeoutExpired):
            return calls, "timeout", ""
        except (OSError, ValueError, RecursionError) as exc:
            return calls, "rpc_error", str(exc)
        finally:
            if channel:
                channel.close()


def execute_code(code, *, allowed, dispatch, context, checkpoint=lambda: None, control=None):
    """The script never sees the host's workspace, environment or tool implementations."""
    if not isinstance(code, str) or not code.strip() or len(code) > 100_000:
        return dict(ok=False, code="invalid_arguments", error="请提供 1 至 100000 字的 Python 编排脚本")
    control = control or ScriptControl()
    names = (READ | WRITE).intersection(allowed)
    output, errors = OutputBuffer(), OutputBuffer()
    timed_out = threading.Event()
    calls = 0
    try:
        with tempfile.TemporaryDirectory(prefix="la-rpc-", dir="/private/tmp") as scratch, \
                socket.socket(socket.AF_UNIX, socket.SOCK_STREAM) as listener:
            address = str(Path(scratch) / "rpc")
            listener.bind(address)
            os.chmod(address, 0o600)
            listener.listen(1)
            token = secrets.token_hex(32)
            env = dict(PATH="/usr/bin:/bin", LANG="en_US.UTF-8", TMPDIR=scratch)
            deadline = time.monotonic() + TIMEOUT
            with subprocess.Popen(["/usr/bin/python3", "-I", "-B", "-u", "-S", "-c", _BOOTSTRAP],
                                  cwd=scratch, env=env, start_new_session=True, stdin=subprocess.PIPE,
                                  stdout=subprocess.PIPE, stderr=subprocess.PIPE) as child:
                def expire():
                    timed_out.set()
                    control.stop(child)

                # A paused session or a blocking host tool must not extend the child's deadline.
                timer = threading.Timer(max(0, deadline - time.monotonic()), expire)
                timer.daemon = True
                try:
                    control.register(child)
                    timer.start()
                    child.stdin.write(f"{address} {token}\n".encode())
                    child.stdin.close()
                    calls, reason, detail = _serve(child, listener, token, code, names, dispatch, checkpoint,
                                                   deadline, output, errors)
                except (TimeoutError, socket.timeout, subprocess.TimeoutExpired):
                    timed_out.set()
                except (OSError, ValueError, RecursionError) as exc:
                    reason, detail = "rpc_error", str(exc)
                finally:
                    timer.cancel()
                    control.stop(child)
                    if timer.ident is not None:
                        timer.join()
    except OSError as exc:
        return dict(ok=False, code="sandbox_failed", error=f"无法启动隔离编排：{exc}")
    if timed_out.is_set() or reason == "timeout":
        timed_out.set()
        reason, detail = "timeout", f"脚本超过 {TIMEOUT} 秒，进程组已停止"
    if child.returncode and not reason:
        reason = "script_error"
        detail = bytes(errors.tail).decode("utf-8", "replace")[-1600:].strip() or "脚本未正常结束"
    receipt = output.receipt(context)
    receipt["stdout"] = receipt.pop("output")
    if reason:
        receipt.update(code=reason, error=detail)
    return dict(ok=not reason, exit_code=child.returncode, timed_out=timed_out.is_set(),
                rpc_calls=calls, **receipt)
