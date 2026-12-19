"""Offline tests for the harbour socket handler. Run from the repository root."""

import datetime as dt
import io
import ipaddress
import json
import sqlite3
import tempfile
import unittest
from contextlib import closing, redirect_stderr
from pathlib import Path
from unittest.mock import patch

from deploy import harbour as h


STAMP = 1_800_000_000_000


def weather_data(icon=62):
    record = dt.datetime.fromtimestamp(STAMP / 1000, dt.timezone.utc).isoformat()
    return {"icon": [icon], "temperature": {"recordTime": record, "data": [
        {"place": "King's Park", "unit": "C", "value": 14},
        {"place": "Hong Kong Observatory", "unit": "C", "value": 15},
    ]}}


class Request:
    """StreamRequestHandler-compatible transport. Doesn't bind or contact a network."""

    def __init__(self, raw):
        self.raw = raw
        self.response = b""

    def settimeout(self, value):
        pass

    def makefile(self, mode, *_):
        return io.BytesIO(self.raw)

    def sendall(self, data):
        self.response += bytes(data)


def call(path="/harbour.json", method="GET", headers=()):
    request = Request(("\r\n".join((method + " " + path + " HTTP/1.1", "Host: test.invalid",
                                 *headers, "", ""))).encode())
    with redirect_stderr(io.StringIO()) as err:
        h.Handler(request, "", None)
        assert not err.getvalue()
    header, body = request.response.split(b"\r\n\r\n")
    assert b"Content-Type: application/json" in header and b"no-store" in header
    return int(header.split()[1]), json.loads(body) if body else None


class WeatherTests(unittest.TestCase):
    def test_hko_codes_and_malformed_samples(self):
        for icon, condition in [(50, "clear"), (61, "cloudy"), (62, "rain"),
                                (65, "thunder"), (76, "cloudy"), (84, "fog")]:
            self.assertEqual(h.parse_weather(weather_data(icon)),
                             {"condition": condition, "temp": 15, "at": STAMP})
        invalid = weather_data()
        invalid["temperature"]["data"].pop()
        for bad in [invalid, {}, None, weather_data(1234), weather_data(True)]:
            self.assertIsNone(h.parse_weather(bad))
        for value in [True, None, float("nan"), "27", -999]:
            invalid = weather_data()
            invalid["temperature"]["data"][1]["value"] = value
            self.assertIsNone(h.parse_weather(invalid))

    def test_stale_and_failed_updates(self):
        service = h.Weather()
        record = h.parse_weather(weather_data())
        with patch.object(h, "now_ms", return_value=STAMP), patch.object(
            h, "fetch_weather", side_effect=[TimeoutError(), record, ValueError(), None]
        ):
            service.refresh()
            self.assertIsNone(service.snapshot(STAMP))
            for _ in range(3):
                service.refresh()
                self.assertEqual(service.snapshot(STAMP), record)
        self.assertIsNone(service.snapshot(STAMP + h.WEATHER_MS + 1))
        self.assertIsNone(service.snapshot(STAMP - 60_001))


class HandlerTests(unittest.TestCase):
    network = ["Sec-Fetch-Site: same-origin", "X-Naiwa-Network: 1"]

    def setUp(self):
        store = tempfile.TemporaryDirectory()
        self.addCleanup(store.cleanup)
        self.probe = Path(store.name) / "live.json"
        self.db = Path(store.name) / "asn.sqlite3"
        self.enterContext(patch.object(h, "PROBE_PATH", self.probe))
        self.enterContext(patch.object(h, "ASN_DATABASE", self.db.as_uri() + "?mode=ro"))
        self.enterContext(patch.object(h, "now_ms", return_value=STAMP))
        self.enterContext(patch.object(h, "weather", h.Weather()))
        self.enterContext(patch.object(h, "fetch_weather", side_effect=AssertionError("per-request fetch")))
        self.enterContext(patch.dict(h.os.environ, {"STATE_DIRECTORY": store.name}))
        self.atlas = Path(store.name) / "atlas.sqlite3"
        self.enterContext(patch.object(h, "atlas", h.Atlas()))

    def test_methods(self):
        self.assertEqual(call(method="HEAD"), (200, None))
        self.assertEqual(call(method="POST")[0], 405)
        self.assertEqual(call("/missing")[0], 404)
        self.assertEqual(call("/harbour.json?anything")[0], 404)

    def test_weather_uses_observation_time_through_ninety_minutes(self):
        sample = h.parse_weather(weather_data())
        cutoff = STAMP + 90 * 60_000
        with patch.object(h, "fetch_weather", return_value=sample):
            for now in [STAMP + 46 * 60_000, cutoff]:
                with patch.object(h, "now_ms", return_value=now):
                    h.weather.latest = None
                    h.weather.refresh()
                    self.assertEqual(call()[1]["weather"], {"condition": "rain", "temp": 15, "at": STAMP})
            with patch.object(h, "now_ms", return_value=cutoff + 1):
                self.assertIsNone(call()[1]["weather"])
                h.weather.latest = None
                h.weather.refresh()
                self.assertIsNone(h.weather.latest)

    def test_probe_only_returns_counts_and_never_turns_failure_into_offline(self):
        self.assertEqual(call(), (200, {"probe": None, "weather": None}))
        record = h.parse_weather(weather_data())
        h.weather.latest = record
        for sample in [{}, {"now": STAMP, "nodes": []},
                       {"now": STAMP, "nodes": [{"on": "false"}]},
                       {"now": STAMP + h.PROBE_MS + 1, "nodes": [{"on": True}]},
                       {"now": STAMP - h.PROBE_MS - 1, "nodes": [{"on": False}]}]:
            self.probe.write_text(json.dumps(sample))
            self.assertEqual(call(), (200, {"probe": None, "weather": record}))
        self.probe.write_text(json.dumps({"now": STAMP, "nodes": [
            {"on": True, "host": "hidden"}, {"on": False, "extra": "private"}
        ]}))
        self.assertEqual(call(), (200, {"probe": {"online": 1, "total": 2, "at": STAMP},
                                         "weather": record}))
        self.probe.write_text("invalid")
        self.assertIsNone(call()[1]["probe"])

    def test_network_guard_and_private_addresses(self):
        ip = "CF-Connecting-IP: 1.1.1.1"
        for values in [[], self.network[:1], self.network[1:],
                       ["Sec-Fetch-Site: cross-site", "X-Naiwa-Network: 1"], self.network * 2]:
            self.assertEqual(call("/network.json", headers=values + [ip])[0], 403)
        for values in [[], [ip, ip], ["CF-Connecting-IP: ::1"], ["CF-Connecting-IP: 10.1.1.2"],
                       ["CF-Connecting-IP: 2001:4860:4860::8888%example"],
                       ["X-Forwarded-For: 1.1.1.1"]]:
            self.assertEqual(call("/network.json", headers=self.network + values)[0], 503)

    def test_network_survives_missing_database(self):
        reply = call("/network.json", headers=self.network + ["CF-Connecting-IP: 1.0.0.1"])
        self.assertEqual(reply, (200, {"ip": "1.0.0.1", "version": 4, "country": "XX",
                                       "asn": None, "operator": None}))
        self.assertFalse(self.db.exists())

    def test_network_summary_requires_one_same_origin_mode_and_omits_address_and_country(self):
        origin, mode = "Sec-Fetch-Site: same-origin", "X-Naiwa-Network: summary"
        ip = "CF-Connecting-IP: 1.1.1.1"
        for headers in [[mode], ["Sec-Fetch-Site: cross-site", mode], [origin, origin, mode],
                        [origin, mode, mode], [*self.network, mode], [origin, "X-Naiwa-Network: other"]]:
            self.assertEqual(call("/network.json", headers=headers + [ip])[0], 403)
        for values in [[], [ip, ip], ["CF-Connecting-IP: 10.0.0.1"]]:
            self.assertEqual(call("/network.json", headers=[origin, mode, *values])[0], 503)
        self.assertEqual(call("/network.json", headers=[origin, mode, ip]),
                         (200, {"version": 4, "asn": None, "operator": None}))
        with patch.object(h, "lookup_asn", return_value=(64512, "Example")):
            for address in ["1.1.1.1", "2606:4700:4700::1111"]:
                headers = [origin, mode, "CF-Connecting-IP: " + address, "CF-IPCountry: HK"]
                status, summary = call("/network.json", headers=headers)
                self.assertEqual(status, 200)
                self.assertEqual(summary, {"version": ipaddress.ip_address(address).version,
                                           "asn": 64512, "operator": "Example"})
                self.assertNotIn(address, json.dumps(summary))
                self.assertEqual(call("/network.json", method="HEAD", headers=headers), (200, None))

    @staticmethod
    def atlas_call(ip="1.1.1.1", country="HK", agent="Mozilla/5.0", origin="same-origin",
                   method="GET", count="1"):
        return call("/atlas.json", method, ["CF-Connecting-IP: " + ip, "CF-IPCountry: " + country,
                                            "User-Agent: " + agent, "Sec-Fetch-Site: " + origin,
                                            "X-Naiwa-Atlas: " + count])

    def test_atlas_reads_filters_and_country_threshold(self):
        self.assertEqual(call("/atlas.json")[1]["countries"], [])
        self.assertEqual(self.atlas_call(method="HEAD"), (200, None))
        for fields in [{"origin": "cross-site"}, {"count": "0"}, {"agent": "Googlebot/2.1"},
                       {"agent": ""}, {"country": "T1"}, {"country": "XX"}, {"country": "GBR"},
                       {"ip": "192.168.1.4"}, {"ip": "invalid"}]:
            self.assertEqual(self.atlas_call(**fields)[1]["countries"], [])
        self.assertFalse(self.atlas.exists())
        for ip in ["1.1.1.1", "1.1.1.1", "2606:4700:4700::1111"]:
            self.assertEqual(self.atlas_call(ip)[1]["countries"], [])
        self.assertEqual(len(h.atlas.seen), 2)
        self.assertEqual(self.atlas_call("8.8.8.8")[1]["countries"], [{"code": "HK", "count": 3}])
        self.atlas_call("1.1.1.1", "JP")
        with closing(sqlite3.connect(self.atlas)) as db:
            self.assertEqual(db.execute("SELECT * FROM countries").fetchall(), [("HK", 3)])
            tables = db.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()
            self.assertEqual(set(tables), {("origin",), ("countries",)})
        blob = self.atlas.read_bytes()
        for private in [b"1.1.1.1", b"Mozilla", b"2606:4700", h.atlas.key, *h.atlas.seen]:
            self.assertNotIn(private, blob)

    def test_atlas_daily_rotation_capacity_and_independent_persistence(self):
        midnight = int(dt.datetime(2026, 12, 21, tzinfo=h.HK).timestamp() * 1000)
        h.atlas.capacity = 2
        with patch.object(h, "now_ms", return_value=midnight - 1):
            self.atlas_call("1.1.1.1")
            self.atlas_call("8.8.8.8")
            self.assertEqual(self.atlas_call("9.9.9.9")[1]["countries"], [])
            self.assertEqual(len(h.atlas.seen), 2)
            old_key = h.atlas.key
        with patch.object(h, "now_ms", return_value=midnight):
            h.atlas.rotate()
            self.assertNotEqual(old_key, h.atlas.key)
            self.assertFalse(h.atlas.seen)
            reply = self.atlas_call("1.1.1.1")[1]
            self.assertEqual(reply, {"countries": [{"code": "HK", "count": 3}], "since": "2026-12-20"})
            with patch.object(h, "atlas", h.Atlas()):
                self.assertFalse(h.atlas.seen)
                self.assertEqual(call("/atlas.json")[1], reply)

    def test_atlas_database_error_isolated(self):
        self.atlas.write_text("damaged database")
        self.assertEqual(self.atlas_call()[0], 503)
        self.assertFalse(h.atlas.seen)
        self.assertEqual(call()[0], 200)

    def test_sqlite_lookup_handles_both_families_and_gaps(self):
        with closing(sqlite3.connect(self.db)) as db:
            db.execute("CREATE TABLE networks(start BLOB PRIMARY KEY, stop BLOB, "
                       "asn INTEGER, name TEXT) WITHOUT ROWID")
            db.execute("CREATE INDEX family ON networks(length(start),start)")
            for cidr, asn in [("1.1.1.0/24", 64512), ("2606:4700:4700::/48", 64513)]:
                net = ipaddress.ip_network(cidr)
                db.execute("INSERT INTO networks VALUES(?, ?, ?, ?)",
                           (net.network_address.packed, net.broadcast_address.packed, asn, "Example"))
            db.commit()
        for ip, version, number in [("1.1.1.0", 4, 64512), ("1.1.1.255", 4, 64512),
                                    ("1.1.2.0", 4, None), ("2606:4700:4700::1111", 6, 64513),
                                    ("2606:4700:4701::1", 6, None)]:
            reply = call("/network.json", headers=self.network + [
                "CF-Connecting-IP: " + ip, "CF-IPCountry: hk"])
            self.assertEqual(reply, (200, {"ip": ip, "version": version, "country": "HK",
                                           "asn": number, "operator": "Example" if number else None}))


if __name__ == "__main__":
    unittest.main()
