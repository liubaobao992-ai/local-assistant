"""Exercise the actual HTTPS worker on an isolated, ephemeral loopback port."""

from concurrent.futures import ThreadPoolExecutor
import hashlib
import http.client
import json
import os
from pathlib import Path
import select
import socket
import ssl
import subprocess
import tempfile
import unittest
from unittest.mock import patch
import uuid

from desktop import remote_server


class RemoteServerTests(unittest.TestCase):
    def setUp(self):
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.profile = Path(folder.name)
        self.start()
        self.addCleanup(self.close)

    def start(self):
        self.child = subprocess.Popen([
            "/usr/bin/python3", "-I", "-B", "-u", remote_server.__file__, str(self.profile),
        ], env=dict(os.environ, LOCAL_AGENT_REMOTE_LOOPBACK="1"),
            stdin=subprocess.PIPE, stdout=subprocess.PIPE, stderr=subprocess.PIPE, bufsize=0)
        ready = self.event("pairing")
        self.port = ready["port"]
        self.pin = ready["pin"]
        self.code = ready["code"]

    def close(self):
        self.child.stdin.close()
        try:
            self.child.wait(timeout=3)
        except subprocess.TimeoutExpired:
            self.child.kill()
            self.child.wait()
            self.fail("Worker did not stop on pipe EOF")
        finally:
            self.child.stdout.close()
            self.child.stderr.close()
        self.assertEqual(self.child.returncode, 0)

    def event(self, expected):
        self.assertTrue(select.select([self.child.stdout], [], [], 6)[0], "No worker event")
        message = json.loads(self.child.stdout.readline())
        self.assertEqual(message["kind"], expected)
        return message

    def control(self, op, **fields):
        self.child.stdin.write(json.dumps({"op": op, **fields}).encode() + b"\n")

    def request(self, path, body=None, token=None):
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        tls.check_hostname = False
        tls.verify_mode = ssl.CERT_NONE
        client = http.client.HTTPSConnection("127.0.0.1", self.port, timeout=5, context=tls)
        try:
            client.connect()
            digest = hashlib.sha256(client.sock.getpeercert(binary_form=True)).hexdigest()
            self.assertEqual(digest, self.pin)
            headers = {"Content-Type": "application/json"}
            if token:
                headers["Authorization"] = "Bearer " + token
            data = None if body is None else json.dumps(body).encode()
            client.request("GET" if body is None else "POST", path, data, headers)
            response = client.getresponse()
            self.assertEqual(response.getheader("Cache-Control"), "no-store")
            return response.status, json.loads(response.read())
        finally:
            client.close()

    def pair(self):
        status, result = self.request("/v1/pair", {"code": self.code})
        self.assertEqual(status, 200)
        self.event("paired")
        return result["token"]

    def test_tls_only_authentication_and_scope(self):
        with socket.create_connection(("127.0.0.1", self.port), timeout=2) as client:
            client.sendall(b"GET /v1/state HTTP/1.1\r\nHost: localhost\r\n\r\n")
            try:
                self.assertFalse(client.recv(4096).startswith(b"HTTP"))
            except ConnectionResetError:
                pass
        paths = [("/v1/state", None), ("/v1/chats/" + str(uuid.uuid4()), None),
                 ("/v1/message", {}), ("/v1/decision", {}), ("/v1/stop", {}), ("/v1/focus", {})]
        for path, body in paths:
            self.assertEqual(self.request(path, body)[0], 401)
            self.assertEqual(self.request(path, body, "x" * 43)[0], 401)
        token = self.pair()
        for path in ["/v1/chats/../state", "/v1/state?id=1", "/v1/chats/invalid", "/v1/pair"]:
            self.assertEqual(self.request(path, token=token)[0], 404)
        self.assertEqual(self.request("/v1/message", {"text": "x" * 65536}, token)[0], 413)
        with ThreadPoolExecutor(1) as pool:
            for path, body in paths:
                future = pool.submit(self.request, path, body, token)
                message = self.event("request")
                self.assertEqual(message["path"], path)
                self.assertEqual(message["method"], "GET" if body is None else "POST")
                self.assertTrue(token not in json.dumps(message))
                self.control("response", id=message["id"], status=200, body={"result": "收到"})
                self.assertEqual(future.result(), (200, {"result": "收到"}))

    def test_pairing_rotates_expires_and_allows_one_concurrent_claim(self):
        self.control("pair")
        fresh = self.event("pairing")["code"]
        self.assertEqual(self.request("/v1/pair", {"code": self.code})[0], 401)
        with ThreadPoolExecutor(2) as pool:
            claims = [pool.submit(self.request, "/v1/pair", {"code": fresh}) for _ in range(2)]
            self.assertEqual(sorted(claim.result()[0] for claim in claims), [200, 401])
        self.assertEqual(self.event("paired")["devices"], 1)
        self.assertEqual(self.request("/v1/pair", {"code": fresh})[0], 401)
        with patch.object(remote_server, "emit"), patch.object(remote_server, "PAIRING_SECONDS", 0):
            desktop = remote_server.Desktop(self.profile)
            desktop.new_pairing()
            self.assertEqual(desktop.pair(desktop.code)[0], 401)
            desktop.expire()
            self.assertIsNone(desktop.code)

    def test_focus_can_only_be_sent_to_the_paired_desktop(self):
        token = self.pair()
        request = {"chat": str(uuid.uuid4())}
        with ThreadPoolExecutor(1) as pool:
            result = pool.submit(self.request, "/v1/focus", request, token)
            event = self.event("request")
            self.assertEqual((event["method"], event["path"], event["body"]), ("POST", "/v1/focus", request))
            self.control("response", id=event["id"], status=200, body={"ok": True})
            self.assertEqual(result.result(), (200, {"ok": True}))
        self.assertEqual(self.request("/v1/focus", token=token)[0], 404)

    def test_persistence_revocation_and_stale_reply(self):
        token = self.pair()
        pin = self.pin
        for name in ["identity.pem", "devices.json"]:
            self.assertEqual((self.profile / name).stat().st_mode & 0o777, 0o600)
        data = (self.profile / "devices.json").read_text()
        self.assertTrue(token not in data and self.code not in data)
        self.assertTrue(hashlib.sha256(token.encode()).hexdigest() in json.loads(data))
        self.close()
        self.start()
        self.assertEqual(self.pin, pin)
        with ThreadPoolExecutor(1) as pool:
            future = pool.submit(self.request, "/v1/state", None, token)
            old = self.event("request")
            self.control("revoke")
            self.event("revoked")
            self.assertEqual(future.result()[0], 401)
            self.control("response", id=old["id"], status=200, body={"ok": True})
        self.assertEqual(self.request("/v1/state", token=token)[0], 401)
        self.assertEqual(self.request("/v1/pair", {"code": self.code})[0], 401)
        self.close()
        self.start()
        self.assertEqual(self.request("/v1/state", token=token)[0], 401)

    def test_disconnect_and_shutdown_while_handshake_is_pending(self):
        with socket.create_connection(("127.0.0.1", self.port), timeout=2):
            self.assertEqual(self.request("/v1/state")[0], 401)
            self.control("stop")
            self.child.wait(timeout=2)
        with self.assertRaises(OSError):
            socket.create_connection(("127.0.0.1", self.port), timeout=2)

    def test_device_revoked_while_reading_post_body(self):
        token = self.pair()
        tls = ssl.SSLContext(ssl.PROTOCOL_TLS_CLIENT)
        tls.check_hostname = False
        tls.verify_mode = ssl.CERT_NONE
        with socket.create_connection(("127.0.0.1", self.port), timeout=3) as raw:
            with tls.wrap_socket(raw) as client:
                self.assertEqual(hashlib.sha256(client.getpeercert(binary_form=True)).hexdigest(), self.pin)
                client.sendall((
                    "POST /v1/message HTTP/1.1\r\nHost: localhost\r\n"
                    f"Authorization: Bearer {token}\r\nContent-Type: application/json\r\n"
                    "Content-Length: 2\r\n\r\n{"
                ).encode("ascii"))
                self.control("revoke")
                self.event("revoked")
                client.sendall(b"}")
                self.assertTrue(client.recv(2048).startswith(b"HTTP/1.0 401"))
        self.control("pair")
        self.event("pairing")  # No stale message was handed to the desktop.

    def test_private_network_allowlist(self):
        for host in ["127.0.0.1", "192.168.2.18", "100.96.1.5", "10.1.0.1", "172.31.2.7"]:
            self.assertTrue(remote_server.private_address(host))
        for host in ["0.0.0.0", "203.0.113.45", "100.128.0.7", "172.32.2.7", "224.0.0.1"]:
            self.assertFalse(remote_server.private_address(host))


if __name__ == "__main__":
    unittest.main()
