"""Opt-in, pinned HTTPS transport. Only the desktop process owns chat state."""

import hashlib
from http.server import BaseHTTPRequestHandler
import ipaddress
import json
import os
from pathlib import Path
import queue
import re
import secrets
import socket
import socketserver
import ssl
import subprocess
import sys
import tempfile
import threading
import time


PAIRING_SECONDS = 300
MAX_BODY = 64 * 1024
REPLY_SECONDS = 8
PRIVATE_NETWORKS = tuple(ipaddress.ip_network(prefix) for prefix in (
    "10.0.0.0/8", "172.16.0.0/12", "192.168.0.0/16", "100.64.0.0/10",
    "169.254.0.0/16", "127.0.0.0/8",
))
CHAT_PATH = re.compile(r"/v1/chats/[\da-fA-F]{8}(?:-[\da-fA-F]{4}){3}-[\da-fA-F]{12}", re.ASCII)
POST_PATHS = {"/v1/message", "/v1/decision", "/v1/stop", "/v1/focus"}
UNAUTHORIZED = (401, {"error": "请重新配对这台设备"})


def private_address(host):
    address = ipaddress.ip_address(host)
    return any(address in network for network in PRIVATE_NETWORKS)


def emit(kind, **fields):
    # Serialize under the bridge lock. This pipe is the only pairing-code output.
    print(json.dumps({"kind": kind, **fields}, separators=(",", ":")), flush=True)


def identity(profile):
    pem = profile / "identity.pem"
    if not pem.exists():
        # Install the key and certificate together so an interrupted first launch
        # cannot leave a mismatched pair or rotate an existing device's pin.
        with tempfile.TemporaryDirectory(dir=profile) as folder:
            key, cert = Path(folder) / "key.pem", Path(folder) / "cert.pem"
            subprocess.run([
                "/usr/bin/openssl", "req", "-newkey", "rsa:2048", "-nodes",
                "-x509", "-sha256", "-days", "3650", "-subj", "/CN=LocalAgent",
                "-keyout", str(key), "-out", str(cert),
            ], stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL, check=True, timeout=15)
            with cert.open("ab") as output:
                output.write(key.read_bytes())
            cert.chmod(0o600)
            cert.replace(pem)
    pem.chmod(0o600)
    marker = "-----END CERTIFICATE-----"
    certificate = pem.read_text(encoding="ascii").partition(marker)[0] + marker
    pin = hashlib.sha256(ssl.PEM_cert_to_DER_cert(certificate)).hexdigest()
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.minimum_version = ssl.TLSVersion.TLSv1_2
    context.load_cert_chain(str(pem))
    return context, pin


class Desktop:
    """Serialize pairing, revocation, and dispatch to the app's private pipe."""

    def __init__(self, profile):
        self.path = profile / "devices.json"
        self.devices = set()
        if self.path.exists():
            saved = json.loads(self.path.read_text(encoding="ascii"))
            if not isinstance(saved, list) or not all(
                    isinstance(item, str) and re.fullmatch("[0-9a-f]{64}", item) for item in saved):
                raise ValueError("Invalid device store")
            self.devices.update(saved)
        self.lock = threading.Lock()
        self.pending = {}
        self.epoch = 0
        self.code = None
        self.expires = 0

    def save(self, devices):
        with tempfile.TemporaryDirectory(dir=self.path.parent) as folder:
            replacement = Path(folder) / "devices.json"
            with replacement.open("w", encoding="ascii") as stream:
                json.dump(sorted(devices), stream)
                stream.flush()
                os.fsync(stream.fileno())
            replacement.replace(self.path)
        self.devices = devices

    def new_pairing(self, **ready):
        with self.lock:
            self.code = secrets.token_urlsafe(24)
            # Wall time also advances while the Mac sleeps.
            self.expires = time.time() + PAIRING_SECONDS
            emit("pairing", code=self.code, devices=len(self.devices), **ready)

    def expire(self):
        with self.lock:
            if self.code and time.time() >= self.expires:
                self.code = None
                emit("expired")

    def pair(self, code):
        with self.lock:
            if (not self.code or time.time() >= self.expires or not isinstance(code, str)
                    or not code.isascii() or not secrets.compare_digest(self.code, code)):
                return 401, {"error": "配对码无效或已过期，请在 Mac 上生成新码"}
            token = secrets.token_urlsafe(32)
            self.save(self.devices | {hashlib.sha256(token.encode("ascii")).hexdigest()})
            self.code = None
            emit("paired", devices=len(self.devices))
            return 200, {"token": token}

    def revoke(self):
        with self.lock:
            self.save(set())
            self.epoch += 1
            self.code = None
            for reply in self.pending.values():
                reply.put_nowait(UNAUTHORIZED)
            self.pending.clear()
            emit("revoked", epoch=self.epoch)

    def authorize(self, headers):
        if len(headers) != 1:
            return None
        bearer = re.fullmatch(r"Bearer ([a-zA-Z0-9_-]{43})", headers[0])
        if not bearer:
            return None
        digest = hashlib.sha256(bearer[1].encode("ascii")).hexdigest()
        with self.lock:
            return digest if digest in self.devices else None

    def dispatch(self, device, method, path, body):
        reply = queue.Queue(maxsize=1)
        key = secrets.token_hex(16)
        with self.lock:
            # A device could have been revoked while we read a slow request.
            if device not in self.devices:
                return UNAUTHORIZED
            self.pending[key] = reply
            emit("request", id=key, epoch=self.epoch, deadline=time.time() + REPLY_SECONDS,
                 method=method, path=path, body=body)
        try:
            result = reply.get(timeout=REPLY_SECONDS)
        except queue.Empty:
            result = 504, {"error": "Mac 响应超时，请刷新状态"}
        with self.lock:
            self.pending.pop(key, None)
            return result if device in self.devices else UNAUTHORIZED

    def respond(self, message):
        with self.lock:
            reply = self.pending.pop(message.get("id"), None)
            if reply is not None:
                status, body = message.get("status"), message.get("body")
                if type(status) is not int or not isinstance(body, dict):
                    status, body = 502, {"error": "Mac 返回了无效响应"}
                reply.put_nowait((status, body))


class Handler(BaseHTTPRequestHandler):
    # One request per connection. Never echo request lines, headers or bodies.
    def log_message(self, *args):
        pass

    def send_error(self, code, message=None, explain=None):
        self.respond(code, {"error": "请求无效"})

    def respond(self, status, payload):
        data = json.dumps(payload, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
        self.send_response_only(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        self.respond(*self.route())

    do_POST = do_GET

    def route(self):
        desktop = self.server.desktop
        pairing = self.command == "POST" and self.path == "/v1/pair"
        if not pairing:
            device = desktop.authorize(self.headers.get_all("Authorization", []))
            if not device:
                return UNAUTHORIZED
        lengths = self.headers.get_all("Content-Length", [])
        if "Transfer-Encoding" in self.headers or len(lengths) > 1:
            return 400, {"error": "请求长度无效"}
        if self.command == "GET":
            if self.path != "/v1/state" and not CHAT_PATH.fullmatch(self.path):
                return 404, {"error": "地址无效"}
            if lengths and lengths != ["0"]:
                return 400, {"error": "查询不能附带请求内容"}
            return desktop.dispatch(device, self.command, self.path, {})
        if not pairing and self.path not in POST_PATHS:
            return 404, {"error": "地址无效"}
        if not lengths or not re.fullmatch(r"[0-9]{1,9}", lengths[0]):
            return 411, {"error": "需要有效的请求长度"}
        if self.headers.get_content_type() != "application/json":
            return 415, {"error": "需要 JSON 请求"}
        length = int(lengths[0])
        if length > MAX_BODY:
            return 413, {"error": "请求内容过长"}
        data = self.rfile.read(length)
        try:
            body = json.loads(data.decode("utf-8"))
            if len(data) != length or not isinstance(body, dict):
                raise ValueError
            # Disallow non-finite JSON numbers and malformed surrogate escapes
            # before forwarding any client data to Foundation.
            json.dumps(body, allow_nan=False, ensure_ascii=False).encode("utf-8")
        except (ValueError, RecursionError):
            return 400, {"error": "JSON 格式无效"}
        if pairing:
            return desktop.pair(body.get("code"))
        return desktop.dispatch(device, self.command, self.path, body)


class Server(socketserver.ThreadingTCPServer):
    allow_reuse_address = True
    daemon_threads = True

    def __init__(self, address, context, desktop):
        self.context = context
        self.desktop = desktop
        self.capacity = threading.BoundedSemaphore(16)
        super().__init__(address, Handler)

    def verify_request(self, request, client_address):
        return (private_address(client_address[0]) and private_address(request.getsockname()[0])
                and self.capacity.acquire(blocking=False))

    @staticmethod
    def interrupt(client):
        # Socket file objects can keep a descriptor alive after close().
        try:
            client.shutdown(socket.SHUT_RDWR)
        except OSError:
            pass

    def process_request_thread(self, request, client_address):
        # Perform the handshake on a bounded worker so a silent TCP peer cannot
        # block the accept loop, expiry notifications or shutdown.
        try:
            request.settimeout(5)
            with self.context.wrap_socket(request, server_side=True, do_handshake_on_connect=False) as client:
                deadline = threading.Timer(15, self.interrupt, args=(client,))
                deadline.start()
                try:
                    client.do_handshake()
                    self.finish_request(client, client_address)
                    # A rejected POST can still have an in-flight body. Closing
                    # with unread data can turn a sent 401/413 into a TCP reset.
                    client.shutdown(socket.SHUT_WR)
                    client.settimeout(0.2)
                    for _ in range(16):
                        if not client.recv(16384):
                            break
                finally:
                    deadline.cancel()
        except OSError:
            pass  # Peer left early, TLS failed, or the request timed out.
        finally:
            request.close()
            self.capacity.release()

    def service_actions(self):
        self.desktop.expire()


def run(profile):
    os.umask(0o077)
    profile.mkdir(mode=0o700, parents=True, exist_ok=True)
    profile.chmod(0o700)
    context, pin = identity(profile)
    desktop = Desktop(profile)
    address = ("127.0.0.1", 0) if os.environ.get("LOCAL_AGENT_REMOTE_LOOPBACK") == "1" else ("0.0.0.0", 8766)
    with Server(address, context, desktop) as server:
        desktop.new_pairing(port=server.server_address[1], pin=pin)
        threading.Thread(target=server.serve_forever, args=(0.2,), daemon=True).start()
        try:
            for line in sys.stdin.buffer:
                try:
                    message = json.loads(line)
                except ValueError:
                    continue
                if not isinstance(message, dict):
                    continue
                op = message.get("op")
                if op == "stop":
                    break
                if op == "pair":
                    desktop.new_pairing()
                elif op == "revoke":
                    desktop.revoke()
                elif op == "response":
                    desktop.respond(message)
        finally:
            server.shutdown()


if __name__ == "__main__":
    try:
        run(Path(sys.argv[1]))
    except (OSError, subprocess.SubprocessError, ValueError):
        emit("failure")
        sys.exit(1)
