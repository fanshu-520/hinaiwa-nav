"""Offline DB-IP / Open-Meteo tests. Run from nav with unittest discover."""

import io
import json
import sqlite3
import tempfile
import threading
import unittest
from contextlib import closing, redirect_stderr, redirect_stdout
from ipaddress import ip_address
from pathlib import Path
from unittest.mock import patch

from deploy import local_weather as weather


NOW = 1_800_000_000
IP4 = ip_address("8.8.8.8")
IP6 = ip_address("2606:4700:4700::1111")
CURRENT = {"time": NOW, "interval": 900, "temperature_2m": 9.1, "weather_code": 3, "is_day": 0}


class LocalWeatherTests(unittest.TestCase):
    def setUp(self):
        store = tempfile.TemporaryDirectory()
        self.addCleanup(store.cleanup)
        self.path = Path(store.name) / "city.sqlite3"
        with closing(sqlite3.connect(self.path)) as db:
            db.executescript("""
                CREATE TABLE cities(start BLOB PRIMARY KEY, stop BLOB, country TEXT, region TEXT,
                    city TEXT, lat REAL, lon REAL) WITHOUT ROWID;
                CREATE INDEX family ON cities(length(start), start);
            """)
        self.insert("8.8.8.0", "8.8.8.8", "HK", "Central", "Alpha", 22.25, 114.188)
        self.insert("8.8.8.11", "8.8.8.12", "HK", None, "Beta", 22.29, 114.155)
        self.insert("2606:4700:4700::1111", "2606:4700:4700::111f", "BR", "São Paulo",
                    "Gama", -23.55, -46.637)
        self.service = weather.LocalWeather(self.path)
        self.now = self.enterContext(patch.object(weather.time, "time", return_value=NOW))
        self.clock = self.enterContext(patch.object(weather.time, "monotonic", return_value=100))
        self.https = self.enterContext(patch.object(weather.http.client, "HTTPSConnection"))
        self.conn = self.https.return_value
        self.reply = self.conn.getresponse.return_value
        self.reply.status = 200
        self.reply.read.return_value = json.dumps({"current": CURRENT}).encode()

    def insert(self, start, stop, *fields):
        with closing(sqlite3.connect(self.path)) as db:
            db.execute("INSERT INTO cities VALUES (?,?,?,?,?,?,?)",
                       (ip_address(start).packed, ip_address(stop).packed, *fields))
            db.commit()

    def advance(self, seconds):
        self.now.return_value += seconds
        self.clock.return_value += seconds

    def test_endpoint_and_generated_query_only_include_coarse_coordinates(self):
        self.assertEqual(self.service.get(IP4), {
            "city": "Alpha", "region": "Central", "country": "HK",
            "at": NOW * 1000, "temp": 9.1, "code": 3, "day": False,
        })
        self.https.assert_called_once_with("api.open-meteo.com", timeout=3)
        self.conn.request.assert_called_once_with(
            "GET", "/v1/forecast?latitude=22.3&longitude=114.2"
            "&current=temperature_2m,weather_code,is_day&timeformat=unixtime")
        self.conn.close.assert_called_once()
        self.reply.read.assert_called_once_with(32769)
        self.reply.read.return_value = json.dumps(
            {"current": {**CURRENT, "is_day": 1, "weather_code": 95}}).encode()
        self.assertEqual(self.service.get(IP6), {
            "city": "Gama", "region": "São Paulo", "country": "BR",
            "at": NOW * 1000, "temp": 9.1, "code": 95, "day": True,
        })
        self.conn.request.assert_called_with(
            "GET", "/v1/forecast?latitude=-23.6&longitude=-46.6"
            "&current=temperature_2m,weather_code,is_day&timeformat=unixtime")

    def test_cache_shares_only_weather_not_city_or_result_objects(self):
        self.service.get(IP4)["temp"] = -5
        result = self.service.get(ip_address("8.8.8.11"))
        self.assertEqual((result["city"], result["region"], result["temp"]), ("Beta", "", 9.1))
        self.assertEqual(self.service.get(ip_address("::ffff:8.8.8.0"))["city"], "Alpha")
        self.https.assert_called_once()
        self.assertEqual(list(self.service._cache), [("22.3", "114.2")])
        self.assertNotIn("Alpha", repr(vars(self.service)))
        self.assertNotIn(str(IP4), repr(vars(self.service)))

    def test_missing_database_and_nonpublic_or_uncovered_addresses(self):
        missing = self.path.parent / "missing.sqlite3"
        self.assertIsNone(weather.LocalWeather(missing).get(IP4))
        self.assertFalse(missing.exists())
        for literal in ["127.0.0.1", "::1", "224.0.0.1", "10.0.0.1", "100.64.0.1",
                        "8.8.8.9", "2606:4700:4700::1120", "2606:4700:4700::1111%a"]:
            self.assertIsNone(self.service.get(ip_address(literal)))
        self.assertIsNone(self.service.get(None))
        self.path.write_bytes(b"bad sqlite")
        self.assertIsNone(self.service.get(IP4))
        self.https.assert_not_called()

    def test_reject_unusable_places(self):
        for index, fields in enumerate([
            ("XX", "Region", "Unknown", 50, 2),
            ("FR", None, "   ", 50, 2),
            ("FR", None, "City", None, 0),
            ("FR", None, "City", 0, 0),
            ("FR", None, "City", 91, 0),
            ("FR", None, "City", 0, -181),
        ]):
            address = "1.1.1." + str(index)
            self.insert(address, address, *fields)
            self.assertIsNone(self.service.get(ip_address(address)))
        self.https.assert_not_called()

    def test_reject_bad_upstream_payloads_and_redirects(self):
        invalid = [{"time": NOW + 301}, {"time": NOW - 3601}, {"time": NOW * 1000},
                   {"weather_code": 100}, {"weather_code": True}, {"is_day": -1},
                   {"temperature_2m": float("nan")}, {"temperature_2m": True}]
        bodies = [json.dumps({"current": {**CURRENT, **value}}).encode() for value in invalid]
        for body in [*bodies, b"[]", b"{}", b"bad JSON", b" " * 32769 + self.reply.read.return_value]:
            self.reply.read.return_value = body
            self.assertIsNone(weather.LocalWeather(self.path).get(IP4))
        self.reply.status = 302
        self.conn.reset_mock()
        self.assertIsNone(self.service.get(IP4))
        self.conn.request.assert_called_once()
        self.reply.read.assert_not_called()

    def test_fallback_keeps_original_timestamp_then_expires_without_logs(self):
        with redirect_stderr(io.StringIO()) as err, redirect_stdout(io.StringIO()) as out:
            first = self.service.get(IP4)
            self.advance(900)
            self.conn.request.side_effect = TimeoutError(str(IP4))
            self.assertEqual(self.service.get(IP4), first)
            self.advance(30)
            self.assertEqual(self.service.get(IP4), first)
            self.assertEqual(self.https.call_count, 2)
            self.advance(2701)
            self.assertIsNone(self.service.get(IP4))
            self.assertEqual(self.https.call_count, 3)
        self.assertEqual((out.getvalue(), err.getvalue()), ("", ""))

    def test_rate_limit_includes_failures_and_reopens(self):
        with patch.object(weather, "REQUEST_LIMITS", ((60, 1), (3600, 2))):
            self.reply.status = 503
            self.assertIsNone(self.service.get(IP4))
            self.reply.status = 200
            self.assertIsNone(self.service.get(IP6))
            self.https.assert_called_once()
            self.advance(61)
            self.assertIsNotNone(self.service.get(IP6))
            self.advance(61)
            self.assertIsNone(self.service.get(IP4))
            self.assertEqual(self.https.call_count, 2)
            self.advance(3600)
            self.reply.read.return_value = json.dumps(
                {"current": {**CURRENT, "time": self.now.return_value}}).encode()
            self.assertIsNotNone(self.service.get(IP4))

    def test_lru_evicts_old_cells(self):
        with patch.object(weather, "MAX_CELLS", 1):
            for address in [IP4, IP6, IP4]:
                self.assertIsNotNone(self.service.get(address))
            self.assertEqual(len(self.service._cache), 1)
            self.assertEqual(self.https.call_count, 3)

    def test_slow_upstream_has_bounded_wait_and_deduplicated_workers(self):
        release = threading.Event()
        self.conn.request.side_effect = lambda *_: release.wait(3)
        with patch.object(weather, "WAIT_SECONDS", .03), patch.object(weather, "MAX_INFLIGHT", 1):
            try:
                self.assertIsNone(self.service.get(IP4))
                self.assertIsNone(self.service.get(ip_address("8.8.8.11")))
                self.assertIsNone(self.service.get(IP6))
                done = next(iter(self.service._inflight.values()))
            finally:
                release.set()
            self.assertTrue(done.wait(2))
            self.assertIsNotNone(self.service.get(IP4))
            self.https.assert_called_once()


if __name__ == "__main__":
    unittest.main()
