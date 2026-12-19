"""Offline DB-IP release discovery, conversion and lookup checks."""

import csv
import gzip
import hashlib
import importlib.util
import io
import ipaddress
import os
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from contextlib import closing
from pathlib import Path
from unittest.mock import patch


SCRIPT = Path(__file__).resolve().parents[1] / "deploy" / "build-city.py"
spec = importlib.util.spec_from_file_location("build_city", SCRIPT)
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)

CSV = (
    '0.0.0.0,0.255.255.255,ZZ,ZZ,,,0,0\n'
    '1.2.3.0,1.2.3.255,AS,CN,"区域, 甲","城市 ""A""",23.5,113.25\r\n'
    '1.2.4.0,1.2.4.255,AS,CN,Test,,12,34\n'
    '1.2.5.0,1.2.5.255,AS,CN,Test,Missing,0,0\n'
    '1.2.6.0,1.2.6.255,SA,EC,,Equator,0,-78.1\n'
    '2001:db8::,2001:db8::ffff,EU,GB,England,London,51.5,0\n'
).encode()
GZ = gzip.compress(CSV)
PATH = "/free/dbip-city-lite-2019-08.csv.gz"
URL = "https://download.db-ip.com" + PATH
PAGE = f"""
<dl><dt>Number of records</dt><dd>7,123,456</dd>
<dt>SHA1SUM</dt><dd class="small">{hashlib.sha1(CSV, usedforsecurity=False).hexdigest()}</dd></dl>
<a class="download" href='{URL}'>Download</a>
<a href="{URL.replace('csv.gz', 'mmdb.gz')}">Binary</a>
"""


class Response(io.BytesIO):
    def __init__(self, data, status=200, length=None):
        super().__init__(data)
        self.status = status
        self.length = length


class CityTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.source = Path(temp.name) / "source.csv"
        self.target = Path(temp.name) / "indexes" / "city.sqlite3"
        self.source.write_bytes(CSV)
        self.connect = self.enterContext(patch.object(builder.http.client, "HTTPSConnection"))
        self.respond = self.connect.return_value.getresponse

    def test_schema_index_boundaries_and_skipped_unknowns(self):
        self.assertEqual(builder.build(self.target, self.source), {4: 2, 16: 1})
        self.connect.assert_not_called()
        if os.name == "posix":
            self.assertEqual(self.target.stat().st_mode & 0o777, 0o644)
        with closing(sqlite3.connect(self.target.as_uri() + "?mode=ro", uri=True)) as db:
            query = ("SELECT stop,country,region,city,lat,lon FROM cities "
                     "WHERE length(start)=? AND start<=? ORDER BY start DESC LIMIT 1")

            def lookup(ip):
                key = ipaddress.ip_address(ip).packed
                row = db.execute(query, (len(key), key)).fetchone()
                return row[1:] if row and row[0] >= key else None

            self.assertIn("family", db.execute("EXPLAIN QUERY PLAN " + query, (4, bytes(4))).fetchone()[-1])
            self.assertIn("WITHOUT ROWID", db.execute("SELECT sql FROM sqlite_master WHERE name='cities'").fetchone()[0])
            for ip in ("1.2.3.0", "1.2.3.255"):
                self.assertEqual(lookup(ip), ("CN", "区域, 甲", '城市 "A"', 23.5, 113.25))
            for ip in ("2001:db8::", "2001:db8::ffff"):
                self.assertEqual(lookup(ip), ("GB", "England", "London", 51.5, 0.0))
            self.assertEqual(lookup("1.2.6.1"), ("EC", "", "Equator", 0.0, -78.1))
            for ip in ("0.0.0.0", "1.2.2.255", "1.2.4.2", "1.2.5.99", "::1", "2001:db8::1:0"):
                self.assertIsNone(lookup(ip))

    def test_cli_replaces_previous_snapshot_using_gzip(self):
        builder.build(self.target, self.source)
        self.source.write_bytes(gzip.compress(CSV.replace(b"London", b"Updated")))
        result = subprocess.run([sys.executable, "-I", "-B", str(SCRIPT), "--input", str(self.source),
                                 "--output", str(self.target)], capture_output=True, timeout=15)
        self.assertEqual(result.returncode, 0, result.stderr)
        with closing(sqlite3.connect(self.target)) as db:
            self.assertEqual(db.execute("SELECT city FROM cities WHERE length(start)=16").fetchone(), ("Updated",))

    def test_bad_sources_and_interrupted_publish_leave_snapshot_untouched(self):
        builder.build(self.target, self.source)
        before = self.target.read_bytes()
        for bad in (
            b"", b"bad csv\n", GZ[:-4], CSV + b"x" * (builder.MAX_LINE + 1),
            CSV.replace(b"1.2.3.255", b"1.2.2.255"), CSV.replace(b"1.2.3.0", b"1.2.3.256"),
            CSV.replace(b"1.2.4.0", b"1.2.3.255"), CSV.replace(b"1.2.3.255", b"::1"),
            CSV.replace(b"23.5", b"91"), CSV.replace(b"-78.1", b"-181"), CSV.replace(b"23.5", b"nan"),
            CSV.replace(b"GB", b"123"), CSV.replace(b"London", b"X\x00Y"), CSV.splitlines()[0],
        ):
            with self.subTest(prefix=bad[:24]):
                self.source.write_bytes(bad)
                with self.assertRaises((EOFError, OSError, ValueError, csv.Error)):
                    builder.build(self.target, self.source)
                self.assertEqual(self.target.read_bytes(), before)
                self.assertEqual(list(self.target.parent.iterdir()), [self.target])
        self.source.write_bytes(CSV)
        with patch.object(builder.os, "replace", side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                builder.build(self.target, self.source)
        self.assertEqual(self.target.read_bytes(), before)
        with self.assertRaises(ValueError):
            builder.build(self.target, self.target)

    def test_release_comes_from_official_page_even_with_an_unrelated_system_date(self):
        self.respond.side_effect = [Response(PAGE.encode()), Response(GZ, length=len(GZ))]
        with builder.source_file(None) as (stream, expected, checksum):
            self.assertEqual(expected, 7_123_456)
            self.assertEqual("".join(builder.lines(stream, checksum)).encode(), CSV)
        self.assertEqual([call.args[0] for call in self.connect.call_args_list], ["db-ip.com", "download.db-ip.com"])
        self.assertEqual([call.args[:2] for call in self.connect.return_value.request.call_args_list],
                         [("GET", builder.PAGE), ("GET", PATH)])
        for url in (URL.replace("2019-08", "2019-13"), URL.replace(".com", ".com.example.org"),
                    URL.replace("https", "http"), URL + "?query", URL.replace("city", "asn")):
            self.respond.side_effect = [Response(PAGE.replace(URL, url).encode())]
            with self.assertRaises(ValueError):
                builder.release()

    def test_download_checks_size_digest_and_record_count(self):
        for download in (
            Response(GZ, status=302), Response(GZ, length=builder.MAX_DOWNLOAD + 1),
            Response(GZ, length=len(GZ) + 1), Response(gzip.compress(CSV + b"\n")),
        ):
            self.respond.side_effect = [Response(PAGE.encode()), download]
            with self.assertRaises(ValueError):
                with builder.source_file(None) as (stream, _, checksum):
                    list(builder.lines(stream, checksum))
            self.assertTrue(download.closed)
        self.respond.side_effect = [Response(PAGE.encode()), Response(GZ)]
        with self.assertRaisesRegex(ValueError, "Incomplete DB-IP CSV"):
            builder.build(self.target)
        self.assertFalse(self.target.exists())
        with patch.object(builder, "MAX_DOWNLOAD", 12), self.assertRaises(ValueError):
            builder.Download(io.BytesIO(GZ)).read()
        with patch.object(builder, "MAX_CSV", 30), self.assertRaises(ValueError):
            builder.build(self.target, self.source)


if __name__ == "__main__":
    unittest.main()
