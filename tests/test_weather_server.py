"""HTTP and worker tests using in-memory streams only, with no weather requests."""

import io
import ipaddress
import json
import socketserver
import subprocess
import sys
import threading
import unittest
from contextlib import redirect_stderr, redirect_stdout
from pathlib import Path
from unittest.mock import patch

from deploy import weather_server as server


SAMPLE = {"city": "香港", "region": "Hong Kong", "country": "HK",
          "temp": 18.1, "code": 61, "day": False, "at": 1_800_000_000_000}
GUARD = ("Sec-Fetch-Site: same-origin", "X-Naiwa-Weather: 1")
IP = "CF-Connecting-IP: 8.8.8.8"
HEADERS = (*GUARD, IP)


class Request:
    def __init__(self, path="/local-weather.json", method="GET", headers=HEADERS):
        self.raw = ("\r\n".join((f"{method} {path} HTTP/1.1", "Host: test.invalid",
                                 *headers, "", ""))).encode()
        self.response = b""
        self.done = threading.Event()

    def settimeout(self, value):
        pass

    def makefile(self, mode, *_):
        return io.BytesIO(self.raw)

    def sendall(self, data):
        self.response += bytes(data)


class FakeServer(server.WeatherWorkers, socketserver.BaseServer):
    def shutdown_request(self, request):
        request.done.set()


class WeatherServerTests(unittest.TestCase):
    def setUp(self):
        self.lookup = self.enterContext(patch.object(server.weather, "get", return_value=SAMPLE))
        self.errors = self.enterContext(redirect_stderr(io.StringIO()))
        self.output = self.enterContext(redirect_stdout(io.StringIO()))

    def tearDown(self):
        self.assertEqual(self.errors.getvalue(), "")
        self.assertEqual(self.output.getvalue(), "")

    def call(self, *args, **kwargs):
        request = Request(*args, **kwargs)
        server.Handler(request, "", None)
        head, body = request.response.split(b"\r\n\r\n", 1)
        self.assertIn(b"Content-Type: application/json", head)
        self.assertIn(b"Cache-Control: private, no-store", head)
        self.assertIn(b"CDN-Cache-Control: no-store", head)
        self.assertIn(b"Cross-Origin-Resource-Policy: same-origin", head)
        self.assertNotIn(b"8.8.8.8", request.response)
        if body:
            self.assertIn(f"Content-Length: {len(body)}".encode(), head)
        return int(head.split()[1]), json.loads(body) if body else None

    def test_get_head_and_address_parsing(self):
        self.assertEqual(self.call(), (200, SAMPLE))
        self.lookup.assert_called_once_with(ipaddress.ip_address("8.8.8.8"))
        self.assertEqual(self.call(method="HEAD"), (200, None))
        for value, expected in [("2606:4700:4700::1111", "2606:4700:4700::1111"),
                                ("::ffff:1.1.1.1", "1.1.1.1")]:
            self.assertEqual(self.call(headers=(*GUARD, "cf-connecting-ip: " + value,
                                                "Content-Length: 0")), (200, SAMPLE))
            self.lookup.assert_called_with(ipaddress.ip_address(expected))

    def test_path_method_and_body_guard(self):
        for path in ("/", "/network.json", "/local-weather.json?city=test",
                     "//local-weather.json", "/local-weather.json/"):
            self.assertEqual(self.call(path)[0], 404)
        for method in ("POST", "OPTIONS", "PUT", "TRACE"):
            self.assertEqual(self.call(method=method)[0], 405)
        for extra in [("Transfer-Encoding: chunked",), ("Content-Length: 1",),
                      ("Content-Length: 0", "content-length: 0")]:
            self.assertEqual(self.call(headers=(*HEADERS, *extra))[0], 400)
        self.lookup.assert_not_called()

    def test_same_origin_opt_in_and_duplicates(self):
        for headers in [(), (IP,), (GUARD[0], IP), (GUARD[1], IP),
                        ("Sec-Fetch-Site: same-site", GUARD[1], IP),
                        (GUARD[0], "X-Naiwa-Weather: 0", IP),
                        (GUARD[0], "X-Naiwa-Weather: 1, 1", IP),
                        (GUARD[0], "X-Naiwa-Weather: 1\r\n ", IP),
                        (*HEADERS, GUARD[0].lower()), (*HEADERS, GUARD[1].lower())]:
            self.assertEqual(self.call(headers=headers), (403, {"error": 403}))
        self.assertEqual(self.call(method="HEAD", headers=()), (403, None))
        self.lookup.assert_not_called()

    def test_never_substitute_untrusted_ip_headers(self):
        for extra in [(), ("X-Forwarded-For: 1.1.1.1",), ("X-Real-IP: 8.8.8.8",),
                      (IP, IP.lower()), (IP + ", 1.1.1.1",)]:
            self.assertEqual(self.call(headers=(*GUARD, *extra))[0], 503)
        for value in ["127.0.0.1", "192.168.0.1", "::ffff:10.1.1.1", "::1", "not-an-ip",
                      "100.64.0.1", "224.0.0.1", "ff02::1", "2606:4700:4700::1111%foo"]:
            self.assertEqual(self.call(headers=(*GUARD, "CF-Connecting-IP: " + value))[0], 503)
        self.lookup.assert_not_called()

    def test_service_failure_is_generic_and_quiet(self):
        self.lookup.return_value = None
        self.assertEqual(self.call(), (503, {"error": 503}))
        self.lookup.side_effect = RuntimeError("sensitive address 8.8.8.8")
        self.assertEqual(self.call(), (503, {"error": 503}))

    def test_bounded_handlers_and_slot_recovery(self):
        started, release = threading.Event(), threading.Event()

        def wait_for_release(address):
            started.set()
            release.wait(3)
            return SAMPLE

        self.lookup.side_effect = wait_for_release
        with patch.object(server, "MAX_HANDLERS", 1), FakeServer("", server.Handler) as service:
            first, busy, next_request = Request(), Request(), Request()
            try:
                service.process_request(first, "")
                self.assertTrue(started.wait(2))
                service.process_request(busy, "")
                self.assertTrue(busy.done.is_set())
                self.assertIn(b"503 Service Unavailable", busy.response)
                self.assertIn(b"no-store", busy.response)
                self.lookup.assert_called_once()
            finally:
                release.set()
            self.assertTrue(first.done.wait(2))
            self.assertIn(b"200 OK", first.response)
            self.assertTrue(service.slots.acquire(timeout=2))
            service.slots.release()
            service.process_request(next_request, "")
            self.assertTrue(next_request.done.wait(2))
            self.assertIn(b"200 OK", next_request.response)

    def test_isolated_mode_loads_sibling_and_refuses_root(self):
        with patch.object(server.os, "geteuid", create=True, return_value=0):
            with self.assertRaises(SystemExit):
                server.main()
        result = subprocess.run(
            [sys.executable, "-I", "-B", "-c",
             "import runpy,sys; assert runpy.run_path(sys.argv[1])['weather']",
             str(Path(server.__file__).resolve())],
            capture_output=True, timeout=10,
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertFalse(result.stdout or result.stderr)

    def test_socket_path_and_permissions(self):
        class NoSocket(socketserver.BaseServer):
            def serve_forever(instance):
                self.assertEqual(instance.server_address, str(path / "weather.sock"))

        path = Path("/run/naiwa-local-weather")
        with patch.object(server.os, "geteuid", create=True, return_value=123), \
                patch.dict(server.os.environ, {"RUNTIME_DIRECTORY": str(path)}), \
                patch.object(server.os, "umask") as umask, \
                patch.object(socketserver, "UnixStreamServer", NoSocket, create=True), \
                patch.object(Path, "is_socket", return_value=False), \
                patch.object(Path, "chmod", autospec=True) as chmod:
            server.main()
        chmod.assert_called_once_with(path / "weather.sock", 0o660)
        self.assertEqual([call.args[0] for call in umask.call_args_list], [0o117, 0o077])


if __name__ == "__main__":
    unittest.main()
