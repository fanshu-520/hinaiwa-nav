"""Offline tests for the ASN builder and harbour lookup integration."""

import gzip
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

from deploy import harbour


SCRIPT = Path(__file__).resolve().parents[1] / "deploy" / "build-asn.py"
spec = importlib.util.spec_from_file_location("build_asn", SCRIPT)
builder = importlib.util.module_from_spec(spec)
spec.loader.exec_module(builder)

TSV = (
    b"1.0.0.0\t1.0.0.255\t64512\tUS\tNetwork One\n"
    b"1.0.1.0\t1.0.3.255\t0\tNone\tNot routed\n"
    b"1.0.4.0\t1.0.4.255\t64513\tAU\tNetwork Two\n"
    b"::\t::1\t0\tNone\tNot routed\n"
    b"2001:db8::\t2001:db8::ffff\t4200000000\tJP\tExample IPv6\r\n"
)


class Response(io.BytesIO):
    def __init__(self, data, status=200, length=None):
        super().__init__(data)
        self.status = status
        self.length = length


class AsnTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.source = Path(temp.name) / "source.tsv"
        self.target = Path(temp.name) / "indexes" / "asn.sqlite3"
        self.source.write_bytes(TSV)
        self.enterContext(patch.object(harbour, "ASN_DATABASE", self.target.as_uri() + "?mode=ro"))
        self.connect = self.enterContext(patch.object(builder.http.client, "HTTPSConnection"))

    def lookup(self, ip):
        return harbour.lookup_asn(ipaddress.ip_address(ip))

    def test_inclusive_ranges_index_and_readonly_consumer(self):
        self.assertEqual(builder.build(self.target, self.source), {4: 2, 16: 1})
        self.connect.assert_not_called()
        if os.name == "posix":
            self.assertEqual(self.target.stat().st_mode & 0o777, 0o644)
        with closing(sqlite3.connect(harbour.ASN_DATABASE, uri=True)) as db:
            self.assertEqual(db.execute("SELECT COUNT(*) FROM networks").fetchone(), (3,))
            query = ("EXPLAIN QUERY PLAN SELECT stop, asn, name FROM networks "
                     "WHERE length(start) = ? AND start <= ? ORDER BY start DESC LIMIT 1")
            self.assertIn("family", db.execute(query, (4, bytes(4))).fetchone()[-1])
        for ip in ("1.0.0.0", "1.0.0.255"):
            self.assertEqual(self.lookup(ip), (64512, "Network One"))
        for ip in ("2001:db8::", "2001:db8::ffff"):
            self.assertEqual(self.lookup(ip), (4200000000, "Example IPv6"))
        for ip in ("0.0.0.0", "1.0.2.0", "1.0.5.1", "::1", "2001:db8::1:0"):
            self.assertEqual(self.lookup(ip), (None, None))

    def test_gzip_cli_can_replace_an_existing_database(self):
        builder.build(self.target, self.source)
        self.source.write_bytes(gzip.compress(TSV.replace(b"Network One", "测试网络".encode())))
        result = subprocess.run(
            [sys.executable, "-I", "-B", str(SCRIPT), "--input", str(self.source),
             "--output", str(self.target)], capture_output=True, timeout=15
        )
        self.assertEqual(result.returncode, 0, result.stderr)
        self.assertEqual(self.lookup("1.0.0.1"), (64512, "测试网络"))

    def test_malformed_or_truncated_input_does_not_displace_snapshot(self):
        builder.build(self.target, self.source)
        before = self.target.read_bytes()
        for bad in [
            b"", b"not tsv\n", gzip.compress(TSV)[:-1], TSV + b"x" * (builder.MAX_LINE + 1),
            TSV.replace(b"1.0.0.255", b"::2"), TSV.replace(b"1.0.4.0", b"1.0.3.255"),
            TSV.replace(b"64512", b"4294967296"), TSV.replace(b"64512", b"-1"),
            TSV.replace(b"1.0.0.0", b"1.0.0.256"), TSV.replace(b"1.0.0.0", b"1.0.1.1"),
            TSV.replace(b"2001:db8::ffff", b"2001:db8::ffff%eth0"),
            b"1.0.0.0\t1.0.0.255\t0\tNone\tNot routed\n",
        ]:
            with self.subTest(prefix=bad[:32]):
                self.source.write_bytes(bad)
                with self.assertRaises((ValueError, OSError, EOFError)):
                    builder.build(self.target, self.source)
                self.assertEqual(self.target.read_bytes(), before)
                self.assertEqual(list(self.target.parent.iterdir()), [self.target])
        with self.assertRaises(ValueError):
            builder.build(self.target, self.target)

    def test_interrupted_publish(self):
        builder.build(self.target, self.source)
        self.source.write_bytes(TSV.replace(b"Network One", b"Replacement"))
        with patch.object(builder.os, "replace", side_effect=PermissionError):
            with self.assertRaises(PermissionError):
                builder.build(self.target, self.source)
        self.assertEqual(self.lookup("1.0.0.1"), (64512, "Network One"))
        self.assertEqual(list(self.target.parent.iterdir()), [self.target])

    def test_download_is_bounded_and_rejects_incomplete_data(self):
        archive = gzip.compress(TSV)
        for response in [
            Response(archive, status=302), Response(archive, length=builder.MAX_DOWNLOAD + 1),
            Response(archive, length=len(archive) + 1), Response(archive),
        ]:
            self.connect.return_value.getresponse.return_value = response
            with self.assertRaises(ValueError):
                builder.build(self.target)
            self.assertFalse(self.target.exists())
            self.assertTrue(response.closed)
        self.connect.assert_called_with("iptoasn.com", timeout=25)
        self.assertEqual(self.connect.return_value.request.call_count, 4)
        with patch.object(builder, "MAX_DOWNLOAD", 8):
            with self.assertRaises(ValueError):
                builder.Download(io.BytesIO(archive)).read()
        with patch.object(builder, "MAX_TSV", 10):
            with self.assertRaises(ValueError):
                builder.build(self.target, self.source)
        self.assertFalse(self.target.exists())


if __name__ == "__main__":
    unittest.main()
