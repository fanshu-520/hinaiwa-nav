"""Private, bounded Unix socket service for the navigation page's local weather."""

import ipaddress
import json
import os
import socketserver
import sys
import threading
from http.server import BaseHTTPRequestHandler
from pathlib import Path

if __package__:
    from .local_weather import LocalWeather
else:
    # Isolated mode omits the script directory. Only trust the installed code directory.
    sys.path.insert(0, str(Path(__file__).resolve().parent))
    from local_weather import LocalWeather


weather = LocalWeather()
MAX_HANDLERS = 8
ROUTE = "/local-weather.json"


def single_header(headers, name):
    values = headers.get_all(name, [])
    if len(values) != 1 or "\r" in values[0] or "\n" in values[0]:
        return ""
    return values[0].strip(" \t")


def public_address(headers):
    raw = single_header(headers, "CF-Connecting-IP")
    if not raw or "%" in raw:
        return None
    try:
        address = ipaddress.ip_address(raw)
    except ValueError:
        return None
    if isinstance(address, ipaddress.IPv6Address):
        if address.is_site_local:
            return None
        address = address.ipv4_mapped or address
    if not address.is_global or address.is_multicast or address.is_reserved:
        return None
    return address


class Handler(BaseHTTPRequestHandler):
    timeout = 2

    def log_message(self, *args):
        pass

    def send_json(self, payload, status=200):
        raw = json.dumps(payload, ensure_ascii=True, allow_nan=False, separators=(",", ":")).encode()
        self.send_response_only(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "private, no-store")
        self.send_header("CDN-Cache-Control", "no-store")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Connection", "close")
        self.end_headers()
        if self.command != "HEAD":
            self.wfile.write(raw)

    def send_error(self, code, message=None, explain=None):
        if code == 501:
            code = 405
        self.send_json({"error": code}, code)

    def do_GET(self):
        # BaseHTTPRequestHandler normalizes multiple leading slashes in self.path.
        if self.path != ROUTE or self.requestline.split()[1] != ROUTE:
            return self.send_error(404)
        if ("Transfer-Encoding" in self.headers or
                ("Content-Length" in self.headers and single_header(self.headers, "Content-Length") != "0")):
            return self.send_error(400)
        if (single_header(self.headers, "Sec-Fetch-Site") != "same-origin"
                or single_header(self.headers, "X-Naiwa-Weather") != "1"):
            return self.send_error(403)
        address = public_address(self.headers)
        if address is None:
            return self.send_error(503)
        try:
            result = weather.get(address)
        except Exception:
            # Keep exception details (including any address) out of the response and journal.
            return self.send_error(503)
        if result is None:
            return self.send_error(503)
        self.send_json(result)

    do_HEAD = do_GET


class WeatherWorkers(socketserver.ThreadingMixIn):
    daemon_threads = True
    request_queue_size = 16

    def __init__(self, *args, **kwargs):
        self.slots = threading.BoundedSemaphore(MAX_HANDLERS)
        super().__init__(*args, **kwargs)

    def process_request(self, request, client_address):
        # Bound threads before spawning, separately from LocalWeather's upstream limit.
        if not self.slots.acquire(blocking=False):
            try:
                request.settimeout(.1)
                request.sendall(b"HTTP/1.0 503 Service Unavailable\r\n"
                                b"Cache-Control: private, no-store\r\nCDN-Cache-Control: no-store\r\n"
                                b"Content-Length: 0\r\nConnection: close\r\n\r\n")
            except OSError:
                pass
            finally:
                self.shutdown_request(request)
            return
        try:
            super().process_request(request, client_address)
        except Exception:
            self.slots.release()
            raise

    def process_request_thread(self, request, client_address):
        try:
            super().process_request_thread(request, client_address)
        finally:
            self.slots.release()

    def handle_error(self, request, client_address):
        # Avoid socketserver's default traceback for disconnected or malformed requests.
        pass


def main():
    if os.geteuid() == 0:
        raise SystemExit("Use an unprivileged service account")
    endpoint = Path(os.environ["RUNTIME_DIRECTORY"]) / "weather.sock"
    if not endpoint.is_symlink() and endpoint.is_socket():
        endpoint.unlink()

    class Server(WeatherWorkers, socketserver.UnixStreamServer):
        pass

    os.umask(0o117)
    with Server(str(endpoint), Handler) as service:
        endpoint.chmod(0o660)
        os.umask(0o077)
        service.serve_forever()


if __name__ == "__main__":
    main()
