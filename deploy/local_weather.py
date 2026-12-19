"""DB-IP City Lite lookup and shared Open-Meteo current conditions.

Reuse one LocalWeather per service process. Only rounded coordinate pairs and
weather samples enter the in-memory cache. No visitor headers are forwarded.
"""

import http.client
import ipaddress
import json
import re
import sqlite3
import threading
import time
from collections import OrderedDict, deque
from contextlib import closing
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path


CITY_DATABASE = Path("/var/lib/naiwa-harbour/city.sqlite3")
MAX_CELLS = 1024
MAX_INFLIGHT = 4
WAIT_SECONDS = 3.6
REFRESH_SECONDS = 15 * 60
RETRY_SECONDS = 60
MAX_AGE = 60 * 60
REQUEST_LIMITS = ((60, 30), (3600, 500), (86400, 5000))
WEATHER_CODES = frozenset((
    0, 1, 2, 3, 45, 48, 51, 53, 55, 56, 57, 61, 63, 65, 66, 67, 71,
    73, 75, 77, 80, 81, 82, 85, 86, 95, 96, 99,
))


def _coordinate(value):
    rounded = Decimal(str(value)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
    return str(rounded) if rounded else "0.0"


def _lookup(uri, address):
    if isinstance(address, ipaddress.IPv6Address):
        if address.scope_id or address.is_site_local:
            return None
        address = address.ipv4_mapped or address
    if (not isinstance(address, (ipaddress.IPv4Address, ipaddress.IPv6Address))
            or not address.is_global or address.is_multicast or address.is_reserved):
        return None
    blob = address.packed
    try:
        with closing(sqlite3.connect(uri, uri=True, timeout=.1)) as db:
            # A missing family index must not turn each request into a table scan.
            db.set_progress_handler(lambda: 1, 100_000)
            row = db.execute(
                "SELECT stop, country, region, city, lat, lon FROM cities "
                "WHERE length(start) = ? AND start <= ? ORDER BY start DESC LIMIT 1",
                (len(blob), blob),
            ).fetchone()
    except sqlite3.Error:
        return None
    if not row:
        return None
    stop, country, region, city, lat, lon = row
    if (not isinstance(stop, bytes) or len(stop) != len(blob) or stop < blob
            or not isinstance(country, str) or not re.fullmatch("[A-Z]{2}", country)
            or country == "XX" or not isinstance(city, str) or not city.strip()
            or (region is not None and not isinstance(region, str))
            or type(lat) not in (float, int) or not -90 <= lat <= 90
            or type(lon) not in (float, int) or not -180 <= lon <= 180
            or (lat == 0 and lon == 0)):
        return None
    place = {"city": city.strip()[:128], "region": (region or "").strip()[:128], "country": country}
    return place, (_coordinate(lat), _coordinate(lon))


def _usable(sample):
    return sample is not None and -300 <= time.time() - sample["at"] / 1000 <= MAX_AGE


def _fetch(cell):
    latitude, longitude = cell
    path = (f"/v1/forecast?latitude={latitude}&longitude={longitude}"
            "&current=temperature_2m,weather_code,is_day&timeformat=unixtime")
    with closing(http.client.HTTPSConnection("api.open-meteo.com", timeout=3)) as conn:
        conn.request("GET", path)
        response = conn.getresponse()
        if response.status != 200:
            return None
        raw = response.read(32769)
        if len(raw) > 32768:
            return None
    current = json.loads(raw)["current"]
    temp, code = current["temperature_2m"], current["weather_code"]
    day, stamp = current["is_day"], current["time"]
    if (type(temp) not in (float, int) or not -100 <= temp <= 70
            or type(code) is not int or code not in WEATHER_CODES
            or type(day) is not int or day not in (0, 1)
            or type(stamp) is not int or not 0 < stamp < 10**11):
        return None
    return {"temp": temp, "code": code, "day": bool(day), "at": stamp * 1000}


class LocalWeather:
    def __init__(self, database=CITY_DATABASE):
        self._uri = Path(database).absolute().as_uri() + "?mode=ro"
        self._lock = threading.Lock()
        self._cache = OrderedDict()
        self._inflight = {}
        self._requests = deque()

    def _allowed(self, now):
        # Rolling windows count failed attempts too. Called under the cache lock.
        while self._requests and self._requests[0] <= now - REQUEST_LIMITS[-1][0]:
            self._requests.popleft()
        for seconds, limit in REQUEST_LIMITS:
            if len(self._requests) >= limit and self._requests[-limit] > now - seconds:
                return False
        self._requests.append(now)
        return True

    def _refresh(self, cell):
        sample = None
        try:
            sample = _fetch(cell)
        except (OSError, http.client.HTTPException, TypeError, KeyError, ValueError, RecursionError):
            pass
        finally:
            with self._lock:
                previous, _ = self._cache.get(cell, (None, 0))
                if _usable(sample) and (not _usable(previous) or sample["at"] >= previous["at"]):
                    entry = sample, time.monotonic() + REFRESH_SECONDS
                else:
                    entry = previous if _usable(previous) else None, time.monotonic() + RETRY_SECONDS
                self._cache[cell] = entry
                self._cache.move_to_end(cell)
                if len(self._cache) > MAX_CELLS:
                    self._cache.popitem(last=False)
                self._inflight.pop(cell).set()

    def _conditions(self, cell):
        with self._lock:
            now = time.monotonic()
            previous, retry_at = self._cache.get(cell, (None, 0))
            if cell in self._cache:
                self._cache.move_to_end(cell)
            if now < retry_at:
                return previous
            event = self._inflight.get(cell)
            if event is None:
                if len(self._inflight) >= MAX_INFLIGHT or not self._allowed(now):
                    return previous
                event = self._inflight[cell] = threading.Event()
                # A socket timeout alone cannot bound DNS or a trickling body.
                try:
                    threading.Thread(target=self._refresh, args=(cell,), daemon=True).start()
                except RuntimeError:
                    self._inflight.pop(cell)
                    return previous
        if not event.wait(WAIT_SECONDS):
            return previous
        with self._lock:
            return self._cache.get(cell, (None, 0))[0]

    def get(self, address: ipaddress.IPv4Address | ipaddress.IPv6Address) -> dict | None:
        location = _lookup(self._uri, address)
        if location is None:
            return None
        place, cell = location
        sample = self._conditions(cell)
        return {**place, **sample} if _usable(sample) else None
