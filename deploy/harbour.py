"""Private Unix-socket backend. No web-server logs, cookies or visitor lookups over the network."""

import datetime as dt
import hmac
import http.client
import ipaddress
import json
import os
import re
import secrets
import socketserver
import sqlite3
import threading
import time
from contextlib import closing
from http.server import BaseHTTPRequestHandler
from pathlib import Path


PROBE_PATH = Path("/run/naiwa-public/live.json")
ASN_DATABASE = "file:/var/lib/naiwa-harbour/asn.sqlite3?mode=ro"
WEATHER_HOST = "data.weather.gov.hk"
WEATHER_PATH = "/weatherAPI/opendata/weather.php?dataType=rhrread&lang=en"
PROBE_MS = 18_000  # Same cutoff used by the public probe dashboard.
WEATHER_MS = 90 * 60_000
MAX_BYTES = 1024 * 1024


def now_ms():
    return time.time_ns() // 1_000_000


def read_json(source):
    raw = source.read(MAX_BYTES + 1)
    if len(raw) > MAX_BYTES:
        raise ValueError("Payload too large")
    return json.loads(raw)


def probe_snapshot(now):
    try:
        with PROBE_PATH.open("rb") as source:
            feed = read_json(source)
        stamp, nodes = feed["now"], feed["nodes"]
        if type(stamp) is not int or abs(now - stamp) > PROBE_MS:
            return None
        if not isinstance(nodes, list) or not nodes or not all(
            isinstance(node, dict) and type(node.get("on")) is bool for node in nodes
        ):
            return None
        return {"online": sum(n["on"] for n in nodes), "total": len(nodes), "at": stamp}
    except (OSError, KeyError, ValueError, TypeError, RecursionError):
        return None


# Hong Kong Observatory: https://www.hko.gov.hk/en/textonly/explain/wxicon.htm
WEATHER_ICONS = {
    "clear": (50, 51, 70, 71, 72, 73, 74, 75, 77, 81, 90, 91),
    "cloudy": (52, 60, 61, 76, 80, 82, 92, 93),
    "rain": (53, 54, 62, 63, 64),
    "thunder": (65,),
    "fog": (83, 84, 85),
}


def parse_weather(feed):
    try:
        # iconUpdateTime may be hours old. Use the time of the temperature observation.
        record = feed["temperature"]
        date = dt.datetime.fromisoformat(record["recordTime"])
        if date.utcoffset() is None:
            return None
        stamp = int(date.timestamp() * 1000)
        temp = next(item["value"] for item in record["data"]
                    if item["place"] == "Hong Kong Observatory" and item["unit"] == "C")
        icon = feed["icon"][0]
        if type(temp) not in (float, int) or not -15 <= temp <= 55 or type(icon) is not int:
            return None
        condition = next(label for label, codes in WEATHER_ICONS.items() if icon in codes)
        return {"condition": condition, "temp": temp, "at": stamp}
    except (KeyError, IndexError, StopIteration, ValueError, TypeError, OverflowError, OSError):
        return None


def fetch_weather():
    # The destination is fixed. Do not forward visitor headers or follow redirects.
    with closing(http.client.HTTPSConnection(WEATHER_HOST, timeout=7)) as conn:
        conn.request("GET", WEATHER_PATH, headers={"Accept": "application/json"})
        response = conn.getresponse()
        if response.status == 200:
            return parse_weather(read_json(response))
    return None


class Weather:
    def __init__(self):
        self.latest = None

    def snapshot(self, now):
        latest = self.latest
        if latest is not None and -60_000 <= now - latest["at"] <= WEATHER_MS:
            return latest
        return None

    def refresh(self):
        try:
            sample = fetch_weather()
            if sample and -60_000 <= now_ms() - sample["at"] <= WEATHER_MS:
                self.latest = sample
        except (OSError, http.client.HTTPException, ValueError, RecursionError):
            # Preserve the last good sample only until it expires.
            pass

    def run(self):
        while True:
            self.refresh()
            time.sleep(600)


weather = Weather()


def lookup_asn(address):
    # Address families have different byte lengths. Do not jump across uncovered gaps.
    blob = address.packed
    try:
        with closing(sqlite3.connect(ASN_DATABASE, uri=True, timeout=.25)) as db:
            row = db.execute(
                "SELECT stop, asn, name FROM networks "
                "WHERE length(start) = ? AND start <= ? ORDER BY start DESC LIMIT 1",
                (len(blob), blob),
            ).fetchone()
        if row:
            stop, number, name = row
            if (isinstance(stop, bytes) and len(stop) == len(blob) and blob <= stop
                    and type(number) is int and 0 < number < 2 ** 32):
                return number, (name.strip()[:160] or None) if isinstance(name, str) else None
    except sqlite3.Error:
        pass
    return None, None


def single_header(headers, name):
    values = headers.get_all(name, [])
    return values[0].strip() if len(values) == 1 else ""


def public_address(headers):
    raw = single_header(headers, "CF-Connecting-IP")
    if not raw or "%" in raw:
        return None
    try:
        address = ipaddress.ip_address(raw)
    except ValueError:
        return None
    if not address.is_global or address.is_multicast:
        return None
    return address


def country_code(headers):
    country = single_header(headers, "CF-IPCountry").upper()
    return country if re.fullmatch("[A-Z]{2}", country) else "XX"


def public_network(headers, *, summary=False):
    address = public_address(headers)
    if address is None:
        return None
    asn, operator = lookup_asn(address)
    if summary:
        return {"version": address.version, "asn": asn, "operator": operator}
    return {"ip": str(address), "version": address.version, "country": country_code(headers),
            "asn": asn, "operator": operator}


HK = dt.timezone(dt.timedelta(hours=8))
ROBOT = re.compile(
    r"bot|spider|crawler|crawl/|headless|preview|lighthouse|monitor|uptime|"
    r"curl/|wget/|python-|go-http|libwww|httpclient|scrapy|playwright|selenium",
    re.IGNORECASE,
)


class Atlas:
    """Only aggregate country totals reach SQLite. The per-day key and digests
    expire at HK midnight and are deliberately lost on service restart.
    Request processing and service_actions run in the same server thread.
    """

    capacity = 25_000

    def __init__(self):
        self.seen = set()
        self.day = None
        self.rotate()

    def rotate(self):
        today = dt.datetime.fromtimestamp(now_ms() / 1000, HK).date()
        if today != self.day:
            self.seen.clear()
            self.key = secrets.token_bytes(32)
            self.day = today

    def record(self, path, headers):
        country = country_code(headers)
        agent = single_header(headers, "User-Agent")
        if (len(self.seen) >= self.capacity or country == "XX" or not agent
                or len(agent) > 1024 or ROBOT.search(agent)):
            return
        address = public_address(headers)
        if address is None:
            return
        if address.version == 6 and address.ipv4_mapped:
            address = address.ipv4_mapped
        digest = hmac.digest(self.key, address.packed, "sha256")
        if digest in self.seen:
            return
        with closing(sqlite3.connect(path, timeout=.25)) as db, db:
            db.execute("CREATE TABLE IF NOT EXISTS origin (id INTEGER PRIMARY KEY CHECK(id=1), "
                       "since TEXT NOT NULL)")
            db.execute("CREATE TABLE IF NOT EXISTS countries (code TEXT PRIMARY KEY "
                       "CHECK(code GLOB '[A-Z][A-Z]'), count INTEGER NOT NULL) WITHOUT ROWID")
            db.execute("INSERT OR IGNORE INTO origin VALUES(1, ?)", (self.day.isoformat(),))
            db.execute("INSERT INTO countries VALUES(?, 1) ON CONFLICT(code) "
                       "DO UPDATE SET count = count + 1", (country,))
        self.seen.add(digest)

    def summary(self, headers=None):
        path = Path(os.environ["STATE_DIRECTORY"]) / "atlas.sqlite3"
        self.rotate()
        if headers is not None:
            self.record(path, headers)
        # Ordinary reads never create a database or change its contents.
        if not path.exists():
            return {"countries": [], "since": self.day.isoformat()}
        with closing(sqlite3.connect(path.as_uri() + "?mode=ro", uri=True, timeout=.25)) as db:
            since = db.execute("SELECT since FROM origin WHERE id=1").fetchone()
            rows = db.execute("SELECT code, count FROM countries WHERE count >= 3 "
                              "ORDER BY count DESC, code")
            return {"countries": [{"code": code, "count": n} for code, n in rows],
                    "since": since[0] if since else self.day.isoformat()}


atlas = Atlas()


class Handler(BaseHTTPRequestHandler):
    timeout = 3

    def log_message(self, *args):
        pass

    def send_json(self, payload, status=200):
        raw = json.dumps(payload, ensure_ascii=True, allow_nan=False, separators=(",", ":")).encode()
        self.send_response_only(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(raw)))
        self.send_header("Cache-Control", "private, no-store")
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
        if self.path == "/harbour.json":
            now = now_ms()
            return self.send_json({"probe": probe_snapshot(now), "weather": weather.snapshot(now)})
        if self.path == "/network.json":
            mode = single_header(self.headers, "X-Naiwa-Network")
            if (single_header(self.headers, "Sec-Fetch-Site") != "same-origin"
                    or mode not in ("1", "summary")):
                return self.send_error(403)
            data = public_network(self.headers, summary=mode == "summary")
            if data is None:
                return self.send_error(503)
            return self.send_json(data)
        if self.path == "/atlas.json":
            return self.atlas()
        return self.send_error(404)

    do_HEAD = do_GET

    def atlas(self):
        count = (self.command == "GET"
                 and single_header(self.headers, "Sec-Fetch-Site") == "same-origin"
                 and single_header(self.headers, "X-Naiwa-Atlas") == "1")
        try:
            result = atlas.summary(self.headers if count else None)
        except (sqlite3.Error, OSError, KeyError, ValueError):
            return self.send_error(503)
        return self.send_json(result)


def main():
    if os.geteuid() == 0:
        raise SystemExit("Use an unprivileged service account")
    endpoint = Path(os.environ["RUNTIME_DIRECTORY"]) / "harbour.sock"
    # systemd owns this private runtime directory. Refuse unexpected non-socket entries.
    if not endpoint.is_symlink() and endpoint.is_socket():
        endpoint.unlink()

    class Server(socketserver.UnixStreamServer):
        request_queue_size = 32

        def service_actions(self):
            atlas.rotate()

        def handle_error(self, request, client_address):
            # A disconnected visitor must not emit a traceback or request metadata.
            pass

    os.umask(0o117)
    with Server(str(endpoint), Handler) as service:
        endpoint.chmod(0o660)
        os.umask(0o077)
        threading.Thread(target=weather.run, daemon=True).start()
        service.serve_forever()


if __name__ == "__main__":
    main()
