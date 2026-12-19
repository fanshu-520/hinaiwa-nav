"""Build harbour.py's read-only ASN index with one download or a local TSV[.gz].

Data: IPtoASN by Frank Denis, https://iptoasn.com/ (PDDL 1.0).
Run manually, e.g. python3 -I -B build-asn.py --output /var/lib/naiwa-harbour/asn.sqlite3
"""

import argparse
import gzip
import http.client
import os
import socket
import sqlite3
import tempfile
import time
import zlib
from contextlib import closing, contextmanager
from pathlib import Path


DEFAULT_DB = Path("/var/lib/naiwa-harbour/asn.sqlite3")
MAX_DOWNLOAD = 48 * 1024 * 1024
MAX_TSV = 256 * 1024 * 1024
MAX_LINE = 4096
MAX_ROWS = 2_000_000


class Download:
    """Bound even chunked responses, including long gzip headers."""

    def __init__(self, source):
        self.source = source
        self.received = 0
        self.deadline = time.monotonic() + 180

    def read(self, size=-1):
        if time.monotonic() > self.deadline:
            raise TimeoutError("IPtoASN download deadline exceeded")
        size = min(size if size >= 0 else MAX_DOWNLOAD + 1, MAX_DOWNLOAD + 1 - self.received)
        data = self.source.read(size)
        self.received += len(data)
        if self.received > MAX_DOWNLOAD:
            raise ValueError("IPtoASN download too large")
        return data


@contextmanager
def source_file(path):
    if path is not None:
        with path.open("rb") as source:
            if source.peek(2)[:2] == b"\x1f\x8b":
                with gzip.GzipFile(fileobj=source) as stream:
                    yield stream
            else:
                yield source
        return

    # No user-supplied destination, redirects, credentials, address queries or retries.
    with closing(http.client.HTTPSConnection("iptoasn.com", timeout=25)) as conn:
        conn.request("GET", "/data/ip2asn-combined.tsv.gz", headers={"User-Agent": "Naiwa-ASN/1.0"})
        with conn.getresponse() as response:
            if response.status != 200:
                raise ValueError(f"IPtoASN returned HTTP {response.status}")
            size = response.length
            if size is not None and not 0 < size <= MAX_DOWNLOAD:
                raise ValueError("Unexpected IPtoASN file size")
            source = Download(response)
            with gzip.GzipFile(fileobj=source) as stream:
                yield stream
            if size is not None and source.received != size:
                raise ValueError("Incomplete IPtoASN download")


def rows(stream, counts):
    previous = {}
    total = 0
    for n, line in enumerate(iter(lambda: stream.readline(MAX_LINE + 1), b""), 1):
        total += len(line)
        if total > MAX_TSV or n > MAX_ROWS or len(line) > MAX_LINE:
            raise ValueError(f"IPtoASN size limit reached at row {n}")
        try:
            left, right, number, _, name = line.rstrip(b"\r\n").split(b"\t")
            family = socket.AF_INET6 if b":" in left else socket.AF_INET
            start = socket.inet_pton(family, left.decode("ascii"))
            stop = socket.inet_pton(family, right.decode("ascii"))
            if (start > stop or start <= previous.get(family, b"")
                    or not number.isdigit() or len(number) > 10 or int(number) >= 2**32):
                raise ValueError("Invalid bounds, ordering or ASN")
            previous[family] = stop
            asn = int(number)
        except (OSError, ValueError) as exc:
            raise ValueError(f"Malformed IPtoASN row {n}") from exc
        if asn == 0:  # Unrouted ranges remain gaps for lookup_asn().
            continue
        counts[len(start)] += 1
        yield start, stop, asn, name.decode("utf-8", "replace").strip()[:160]


def build(output=DEFAULT_DB, source=None):
    if output.is_symlink() or (source is not None and output.exists() and output.samefile(source)):
        raise ValueError("Use a separate regular file for the database")
    output.parent.mkdir(parents=True, exist_ok=True)
    counts = {4: 0, 16: 0}
    # Publish only a complete, closed database on the same filesystem. Readers of
    # the old inode can finish their queries without waiting for the refresh.
    with tempfile.TemporaryDirectory(dir=output.parent, prefix=".asn-") as folder:
        staging = Path(folder) / "new.sqlite3"
        with closing(sqlite3.connect(staging)) as db, db:
            db.execute("PRAGMA cache_size=-8192")
            db.execute("PRAGMA temp_store=FILE")
            db.execute("PRAGMA mmap_size=0")
            db.execute("CREATE TABLE networks(start BLOB PRIMARY KEY, stop BLOB, "
                       "asn INTEGER, name TEXT) WITHOUT ROWID")
            db.execute("CREATE INDEX family ON networks(length(start),start)")
            with source_file(source) as stream:
                db.executemany("INSERT INTO networks VALUES (?, ?, ?, ?)", rows(stream, counts))
            if not any(counts.values()):
                raise ValueError("No routed addresses")
            if source is None and (counts[4] < 100_000 or counts[16] < 20_000):
                raise ValueError("Incomplete IPv4/IPv6 feed")
            if db.execute("PRAGMA quick_check").fetchone() != ("ok",):
                raise ValueError("ASN database failed validation")
        staging.chmod(0o644)
        os.replace(staging, output)
    return counts


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--input", type=Path, help="Local TSV or gzip file instead of downloading")
    parser.add_argument("--output", type=Path, default=DEFAULT_DB, help="Destination SQLite file")
    args = parser.parse_args()
    try:
        counts = build(args.output, args.input)
    except (EOFError, OSError, ValueError, sqlite3.Error, http.client.HTTPException, zlib.error) as exc:
        parser.exit(1, f"ASN build failed: {exc}\n")
    print(f"{args.output}: {counts[4]} IPv4 and {counts[16]} IPv6 routed ranges")


if __name__ == "__main__":
    main()
