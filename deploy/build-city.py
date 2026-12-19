"""Build the local IP-to-city lookup, never sending visitor addresses upstream.

Source: DB-IP IP to City Lite, https://db-ip.com/db/download/ip-to-city-lite
CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ . This conversion omits
unlocated blocks. Credit and link to https://db-ip.com on every page using it.

Run manually with python3 -I -B build-city.py or use --input FILE.csv.gz.
"""

import argparse
import csv
import gzip
import hashlib
import http.client
import os
import re
import socket
import sqlite3
import tempfile
import time
import zlib
from contextlib import closing, contextmanager
from html.parser import HTMLParser
from pathlib import Path


DEFAULT_DB = Path("/var/lib/naiwa-harbour/city.sqlite3")
PAGE = "/db/download/ip-to-city-lite"
DOWNLOAD_HOST = "download.db-ip.com"
MAX_PAGE = 512 * 1024
MAX_DOWNLOAD = 240 * 1024 * 1024
MAX_CSV = 1536 * 1024 * 1024
MAX_LINE = 4096
MAX_ROWS = 16_000_000


class Releases(HTMLParser):
    """Only accept a monthly CSV on DB-IP's download host, regardless of local time."""

    def __init__(self):
        super().__init__()
        self.releases = {}
        self.count = self.checksum = None

    def handle_data(self, data):
        text = data.strip()
        if re.fullmatch(r"\d{1,3}(?:,\d{3}){2,3}|\d{7,9}", text):
            self.count = int(text.replace(",", ""))
        elif re.fullmatch(r"[a-fA-F0-9]{40}", text):
            self.checksum = text.lower()

    def handle_starttag(self, tag, attrs):
        if tag != "a":
            return
        href = dict(attrs).get("href") or ""
        match = re.fullmatch(
            r"https://download\.db-ip\.com(/free/dbip-city-lite-\d{4}-(?:0[1-9]|1[0-2])\.csv\.gz)", href
        )
        if match and self.count and self.checksum:
            self.releases[match[1]] = self.count, self.checksum


@contextmanager
def get(host, path, limit):
    with closing(http.client.HTTPSConnection(host, timeout=35)) as conn:
        conn.request("GET", path, headers={"User-Agent": "Naiwa-City/1.0"})
        with conn.getresponse() as response:
            if response.status != 200:
                raise ValueError(f"DB-IP returned HTTP {response.status}")
            if response.length is not None and not 0 < response.length <= limit:
                raise ValueError("Unexpected DB-IP response size")
            yield response


def release():
    with get("db-ip.com", PAGE, MAX_PAGE) as response:
        html = response.read(MAX_PAGE + 1)
    if len(html) > MAX_PAGE:
        raise ValueError("DB-IP release page too large")
    parser = Releases()
    parser.feed(html.decode("utf-8"))
    parser.close()
    if not parser.releases:
        raise ValueError("DB-IP City Lite CSV release or metadata not found")
    path = max(parser.releases)
    count, checksum = parser.releases[path]
    if not 1_000_000 <= count <= MAX_ROWS:
        raise ValueError("Unexpected DB-IP release size")
    return path, count, checksum


class Download:
    """Bound compressed bytes, including chunked HTTP responses and gzip headers."""

    def __init__(self, response):
        self.response = response
        self.received = 0
        self.deadline = time.monotonic() + 1200

    def read(self, size=-1):
        if time.monotonic() > self.deadline:
            raise TimeoutError("DB-IP download deadline exceeded")
        size = min(size if size >= 0 else MAX_DOWNLOAD + 1, MAX_DOWNLOAD + 1 - self.received)
        data = self.response.read(size)
        self.received += len(data)
        if self.received > MAX_DOWNLOAD:
            raise ValueError("DB-IP download too large")
        return data


@contextmanager
def source_file(path):
    if path is not None:
        with path.open("rb") as source:
            if source.peek(2)[:2] == b"\x1f\x8b":
                with gzip.GzipFile(fileobj=source) as stream:
                    yield stream, None, None
            else:
                yield source, None, None
        return

    path, expected, checksum = release()
    print(f"Downloading {path} ({expected:,} records)", flush=True)
    with get(DOWNLOAD_HOST, path, MAX_DOWNLOAD) as response:
        size = response.length
        source = Download(response)
        with gzip.GzipFile(fileobj=source) as stream:
            yield stream, expected, checksum
        if size is not None and source.received != size:
            raise ValueError("Incomplete DB-IP download")


def lines(stream, checksum):
    total = 0
    # DB-IP lists SHA1SUM and size for the uncompressed file.
    digest = hashlib.sha1(usedforsecurity=False) if checksum else None
    while line := stream.readline(MAX_LINE + 1):
        total += len(line)
        if len(line) > MAX_LINE or total > MAX_CSV:
            raise ValueError("DB-IP CSV size limit exceeded")
        if digest is not None:
            digest.update(line)
        yield line.decode("utf-8")
    if digest is not None and digest.hexdigest() != checksum:
        raise ValueError("DB-IP CSV checksum mismatch")


def rows(stream, counts, expected=None, checksum=None):
    previous = {}
    n = 0
    for n, row in enumerate(csv.reader(lines(stream, checksum), strict=True), 1):
        if n > MAX_ROWS:
            raise ValueError("DB-IP row limit exceeded")
        try:
            left, right, _, country, region, city, latitude, longitude = row
            family = socket.AF_INET6 if ":" in left else socket.AF_INET
            start = socket.inet_pton(family, left)
            stop = socket.inet_pton(family, right)
            if start > stop or start <= previous.get(family, b""):
                raise ValueError("Invalid IP range or ordering")
            previous[family] = stop
            if not (len(country) == 2 and country.isascii() and country.isalpha() and country.isupper()):
                raise ValueError("Invalid country code")
            region, city = region.strip(), city.strip()
            if len(city) > 256 or len(region) > 256 or not (city + region).isprintable():
                raise ValueError("Invalid place name")
            if country == "ZZ" or not city or not latitude or not longitude:
                continue
            lat, lon = float(latitude), float(longitude)
            if not (-90 <= lat <= 90 and -180 <= lon <= 180):
                raise ValueError("Invalid coordinates")
            if lat == lon == 0:
                continue
        except (ValueError, OSError) as exc:
            raise ValueError(f"Malformed DB-IP row {n}: {exc}") from exc
        counts[len(start)] += 1
        yield start, stop, country, region, city, lat, lon
    if expected is not None and n != expected:
        raise ValueError(f"Incomplete DB-IP CSV ({n} of {expected} records)")


def build(output=DEFAULT_DB, source=None):
    if output.is_symlink() or (source is not None and output.exists() and output.samefile(source)):
        raise ValueError("Use a separate regular file for the database")
    output.parent.mkdir(parents=True, exist_ok=True)
    counts = {4: 0, 16: 0}
    with tempfile.TemporaryDirectory(dir=output.parent, prefix=".city-") as folder:
        staging = Path(folder) / "new.sqlite3"
        with closing(sqlite3.connect(staging)) as db, db:
            db.execute("PRAGMA cache_size=-16384")
            db.execute("PRAGMA temp_store=FILE")
            db.execute("PRAGMA mmap_size=0")
            db.execute("CREATE TABLE cities(start BLOB PRIMARY KEY, stop BLOB, country TEXT, "
                       "region TEXT, city TEXT, lat REAL, lon REAL) WITHOUT ROWID")
            db.execute("CREATE INDEX family ON cities(length(start),start)")
            with source_file(source) as (stream, expected, checksum):
                db.executemany("INSERT INTO cities VALUES (?, ?, ?, ?, ?, ?, ?)",
                               rows(stream, counts, expected, checksum))
            if not any(counts.values()):
                raise ValueError("No located addresses")
            if source is None and (counts[4] < 100_000 or counts[16] < 20_000):
                raise ValueError("Incomplete IPv4/IPv6 feed")
            if db.execute("PRAGMA quick_check").fetchone() != ("ok",):
                raise ValueError("City database failed validation")
        staging.chmod(0o644)
        os.replace(staging, output)
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, help="Local CSV or gzip file instead of downloading")
    parser.add_argument("--output", type=Path, default=DEFAULT_DB, help="Destination SQLite file")
    args = parser.parse_args()
    try:
        counts = build(args.output, args.input)
    except (EOFError, OSError, ValueError, csv.Error, sqlite3.Error, http.client.HTTPException, zlib.error) as exc:
        parser.exit(1, f"City build failed: {exc}\n")
    print(f"{args.output}: {counts[4]} IPv4 and {counts[16]} IPv6 located ranges")


if __name__ == "__main__":
    main()
