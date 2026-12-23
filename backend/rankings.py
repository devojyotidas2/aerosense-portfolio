import json
import math
import re
import threading
import time
from concurrent.futures import ThreadPoolExecutor
from dataclasses import dataclass
from datetime import date
from functools import lru_cache
from html.parser import HTMLParser
from urllib.error import HTTPError, URLError
from urllib.parse import urlencode, urlparse
from urllib.request import Request, urlopen


_SOURCE_PAGES = {
    "live-cities": "https://www.aqi.in/in/real-time-most-polluted-city-ranking",
    "annual-cities": "https://www.aqi.in/in/world-most-polluted-cities",
    "annual-countries": "https://www.aqi.in/in/world-most-polluted-countries",
}
_MAX_PAGE_BYTES = 12 * 1024 * 1024
_OPEN_METEO_URL = "https://air-quality-api.open-meteo.com/v1/air-quality"
_OPEN_METEO_DOCS = "https://open-meteo.com/en/docs/air-quality-api"
_OPEN_METEO_BATCH_SIZE = 12
_MAX_OPEN_METEO_BYTES = 24 * 1024 * 1024
_LIVE_CACHE_SECONDS = 300


@dataclass(frozen=True)
class CityLocation:
    name: str
    country: str
    latitude: float
    longitude: float


CITY_LOCATIONS = (
    CityLocation("New Delhi", "India", 28.6139, 77.2090),
    CityLocation("Kolkata", "India", 22.5726, 88.3639),
    CityLocation("Mumbai", "India", 19.0760, 72.8777),
    CityLocation("Lahore", "Pakistan", 31.5204, 74.3587),
    CityLocation("Karachi", "Pakistan", 24.8607, 67.0011),
    CityLocation("Peshawar", "Pakistan", 34.0151, 71.5249),
    CityLocation("Dhaka", "Bangladesh", 23.8103, 90.4125),
    CityLocation("Chattogram", "Bangladesh", 22.3569, 91.7832),
    CityLocation("Khulna", "Bangladesh", 22.8456, 89.5403),
    CityLocation("Beijing", "China", 39.9042, 116.4074),
    CityLocation("Shanghai", "China", 31.2304, 121.4737),
    CityLocation("Chengdu", "China", 30.5728, 104.0668),
    CityLocation("Kathmandu", "Nepal", 27.7172, 85.3240),
    CityLocation("Pokhara", "Nepal", 28.2096, 83.9856),
    CityLocation("Biratnagar", "Nepal", 26.4525, 87.2718),
    CityLocation("Ulaanbaatar", "Mongolia", 47.9184, 106.9177),
    CityLocation("Erdenet", "Mongolia", 49.0271, 104.0444),
    CityLocation("Darkhan", "Mongolia", 49.4647, 105.9746),
    CityLocation("Baghdad", "Iraq", 33.3152, 44.3661),
    CityLocation("Basra", "Iraq", 30.5085, 47.7804),
    CityLocation("Erbil", "Iraq", 36.1911, 44.0092),
    CityLocation("Tehran", "Iran", 35.6892, 51.3890),
    CityLocation("Isfahan", "Iran", 32.6546, 51.6680),
    CityLocation("Mashhad", "Iran", 36.2605, 59.6168),
    CityLocation("Kabul", "Afghanistan", 34.5553, 69.2075),
    CityLocation("Kandahar", "Afghanistan", 31.6289, 65.7372),
    CityLocation("Herat", "Afghanistan", 34.3529, 62.2040),
    CityLocation("Cairo", "Egypt", 30.0444, 31.2357),
    CityLocation("Alexandria", "Egypt", 31.2001, 29.9187),
    CityLocation("Asyut", "Egypt", 27.1809, 31.1837),
    CityLocation("Lagos", "Nigeria", 6.5244, 3.3792),
    CityLocation("Kano", "Nigeria", 12.0022, 8.5919),
    CityLocation("Abuja", "Nigeria", 9.0765, 7.3986),
    CityLocation("Jakarta", "Indonesia", -6.2088, 106.8456),
    CityLocation("Surabaya", "Indonesia", -7.2575, 112.7521),
    CityLocation("Bandung", "Indonesia", -6.9175, 107.6191),
    CityLocation("Hanoi", "Vietnam", 21.0285, 105.8542),
    CityLocation("Ho Chi Minh City", "Vietnam", 10.8231, 106.6297),
    CityLocation("Hai Phong", "Vietnam", 20.8449, 106.6881),
    CityLocation("Bangkok", "Thailand", 13.7563, 100.5018),
    CityLocation("Chiang Mai", "Thailand", 18.7883, 98.9853),
    CityLocation("Khon Kaen", "Thailand", 16.4419, 102.8350),
    CityLocation("Istanbul", "Turkey", 41.0082, 28.9784),
    CityLocation("Ankara", "Turkey", 39.9334, 32.8597),
    CityLocation("Gaziantep", "Turkey", 37.0662, 37.3833),
    CityLocation("Mexico City", "Mexico", 19.4326, -99.1332),
    CityLocation("Guadalajara", "Mexico", 20.6597, -103.3496),
    CityLocation("Monterrey", "Mexico", 25.6866, -100.3161),
    CityLocation("São Paulo", "Brazil", -23.5505, -46.6333),
    CityLocation("Rio de Janeiro", "Brazil", -22.9068, -43.1729),
    CityLocation("Belo Horizonte", "Brazil", -19.9167, -43.9345),
    CityLocation("Santiago", "Chile", -33.4489, -70.6693),
    CityLocation("Temuco", "Chile", -38.7359, -72.5904),
    CityLocation("Valparaíso", "Chile", -33.0472, -71.6127),
    CityLocation("Accra", "Ghana", 5.6037, -0.1870),
    CityLocation("Kumasi", "Ghana", 6.6885, -1.6244),
    CityLocation("Tamale", "Ghana", 9.4034, -0.8424),
    CityLocation("Johannesburg", "South Africa", -26.2041, 28.0473),
    CityLocation("Durban", "South Africa", -29.8587, 31.0218),
    CityLocation("Pretoria", "South Africa", -25.7479, 28.2293),
)

_live_fallback_lock = threading.Lock()
_live_fallback_expires_at = 0.0
_live_fallback_response = None


class RankingSourceError(RuntimeError):
    pass


def _fetch_open_meteo_batch(cities, params):
    query = dict(params)
    query["latitude"] = ",".join(f"{city.latitude:.4f}" for city in cities)
    query["longitude"] = ",".join(f"{city.longitude:.4f}" for city in cities)
    request = Request(
        f"{_OPEN_METEO_URL}?{urlencode(query)}",
        headers={"User-Agent": "AeroSense AQI Dashboard/1.0"},
    )
    try:
        with urlopen(request, timeout=60) as response:
            body = response.read(_MAX_OPEN_METEO_BYTES + 1)
            if len(body) > _MAX_OPEN_METEO_BYTES:
                raise RankingSourceError("Open-Meteo fallback response exceeded the supported size.")
    except HTTPError as error:
        raise RankingSourceError(f"Open-Meteo returned HTTP {error.code}.") from error
    except (URLError, TimeoutError, OSError) as error:
        raise RankingSourceError("Could not retrieve fallback data from Open-Meteo.") from error

    try:
        payload = json.loads(body.decode("utf-8"))
    except (UnicodeDecodeError, json.JSONDecodeError) as error:
        raise RankingSourceError("Open-Meteo returned invalid JSON.") from error

    if isinstance(payload, dict) and payload.get("error"):
        reason = payload.get("reason") or "invalid request"
        raise RankingSourceError(f"Open-Meteo rejected the fallback request: {reason}.")
    if isinstance(payload, dict):
        responses = [payload]
    elif isinstance(payload, list):
        responses = payload
    else:
        raise RankingSourceError("Open-Meteo returned an unexpected response shape.")
    if len(responses) != len(cities) or any(not isinstance(item, dict) for item in responses):
        raise RankingSourceError("Open-Meteo returned an incomplete location response.")
    return responses


def _fetch_open_meteo_for_cities(cities, params):
    batches = [
        cities[index:index + _OPEN_METEO_BATCH_SIZE]
        for index in range(0, len(cities), _OPEN_METEO_BATCH_SIZE)
    ]
    with ThreadPoolExecutor(max_workers=min(4, len(batches))) as executor:
        futures = [
            executor.submit(_fetch_open_meteo_batch, batch, params)
            for batch in batches
        ]
        city_responses = []
        for batch, future in zip(batches, futures):
            city_responses.extend(zip(batch, future.result()))
    return city_responses


def _number_or_none(value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        return None
    return float(value) if math.isfinite(value) else None


def _average(values):
    valid_values = [value for value in values if value is not None]
    if not valid_values:
        return None
    return round(sum(valid_values) / len(valid_values), 1)


def _us_aqi_status(value):
    if value <= 50:
        return "Good"
    if value <= 100:
        return "Moderate"
    if value <= 150:
        return "Unhealthy for Sensitive Groups"
    if value <= 200:
        return "Unhealthy"
    if value <= 300:
        return "Very Unhealthy"
    return "Hazardous"


def _build_live_fallback():
    city_responses = _fetch_open_meteo_for_cities(
        CITY_LOCATIONS,
        {"current": "us_aqi", "timezone": "UTC"},
    )
    entries = []
    updated_at = None
    for city, response in city_responses:
        current = response.get("current")
        if not isinstance(current, dict):
            raise RankingSourceError(
                f"Open-Meteo returned incomplete current data for {city.name}, {city.country}."
            )
        value = _number_or_none(current.get("us_aqi"))
        if value is None:
            continue
        updated_at = updated_at or current.get("time")
        entries.append({
            "rank": 0,
            "name": f"{city.name}, {city.country}",
            "value": value,
            "status": _us_aqi_status(value),
            "monthly_values": [],
            "url": None,
        })

    entries.sort(key=lambda entry: (-entry["value"], entry["name"]))
    entries = entries[:10]
    if len(entries) < 10:
        raise RankingSourceError("Open-Meteo returned fewer than 10 current city readings.")
    for rank, entry in enumerate(entries, start=1):
        entry["rank"] = rank
    return {
        "type": "live-cities",
        "year": date.today().year,
        "updated_at": updated_at,
        "aqi_scale": "AQI (US)",
        "source_name": "Open-Meteo fallback",
        "source_url": _OPEN_METEO_DOCS,
        "is_live": True,
        "entries": entries,
    }


def _get_live_fallback():
    global _live_fallback_expires_at, _live_fallback_response
    with _live_fallback_lock:
        if _live_fallback_response and time.monotonic() < _live_fallback_expires_at:
            return _live_fallback_response
        _live_fallback_response = _build_live_fallback()
        _live_fallback_expires_at = time.monotonic() + _LIVE_CACHE_SECONDS
        return _live_fallback_response


def _summarize_annual_city(city, response):
    hourly = response.get("hourly")
    times = hourly.get("time") if isinstance(hourly, dict) else None
    values = hourly.get("us_aqi") if isinstance(hourly, dict) else None
    if not isinstance(times, list) or not isinstance(values, list) or len(times) != len(values):
        raise RankingSourceError(
            f"Open-Meteo returned incomplete annual data for {city.name}, {city.country}."
        )

    monthly = [[] for _ in range(12)]
    yearly = []
    for timestamp, raw_value in zip(times, values):
        value = _number_or_none(raw_value)
        if value is None:
            continue
        try:
            month = int(timestamp[5:7])
        except (TypeError, ValueError, IndexError) as error:
            raise RankingSourceError("Open-Meteo returned an invalid hourly timestamp.") from error
        if month < 1 or month > 12:
            raise RankingSourceError("Open-Meteo returned an invalid hourly month.")
        monthly[month - 1].append(value)
        yearly.append(value)

    annual_value = _average(yearly)
    if annual_value is None:
        return None
    return {
        "name": f"{city.name}, {city.country}",
        "country": city.country,
        "value": annual_value,
        "monthly_values": [_average(month_values) for month_values in monthly],
    }


@lru_cache(maxsize=1)
def _get_annual_city_stats(year):
    start_date = f"{year}-01-01"
    end_date = f"{year}-12-31"
    city_responses = _fetch_open_meteo_for_cities(
        CITY_LOCATIONS,
        {
            "hourly": "us_aqi",
            "start_date": start_date,
            "end_date": end_date,
            "timezone": "UTC",
        },
    )
    stats = [
        city_stats
        for city, response in city_responses
        if (city_stats := _summarize_annual_city(city, response)) is not None
    ]
    if len(stats) < 10:
        raise RankingSourceError("Open-Meteo returned fewer than 10 annual city readings.")
    return tuple(stats)


def _build_annual_country_stats(city_stats):
    countries = {}
    for city in city_stats:
        country = countries.setdefault(
            city["country"],
            {"annual_values": [], "monthly_values": [[] for _ in range(12)]},
        )
        country["annual_values"].append(city["value"])
        for index, value in enumerate(city["monthly_values"]):
            if value is not None:
                country["monthly_values"][index].append(value)

    stats = []
    for country_name, values in countries.items():
        annual_value = _average(values["annual_values"])
        if annual_value is None:
            continue
        stats.append({
            "name": country_name,
            "value": annual_value,
            "monthly_values": [
                _average(month_values)
                for month_values in values["monthly_values"]
            ],
        })
    return stats


def _build_annual_fallback(ranking_type):
    year = date.today().year - 1
    city_stats = _get_annual_city_stats(year)
    if ranking_type == "annual-cities":
        stats = list(city_stats)
    else:
        stats = _build_annual_country_stats(city_stats)
    stats.sort(key=lambda entry: (-entry["value"], entry["name"]))
    entries = [
        {
            "rank": rank,
            "name": entry["name"],
            "value": entry["value"],
            "status": None,
            "monthly_values": entry["monthly_values"],
            "url": None,
        }
        for rank, entry in enumerate(stats[:10], start=1)
    ]
    if len(entries) < 10:
        raise RankingSourceError("Open-Meteo returned fewer than 10 annual rankings.")
    return {
        "type": ranking_type,
        "year": year,
        "updated_at": None,
        "aqi_scale": "AQI (US)",
        "source_name": "Open-Meteo fallback",
        "source_url": _OPEN_METEO_DOCS,
        "is_live": False,
        "entries": entries,
    }


def _fetch_open_meteo_fallback(ranking_type):
    if ranking_type == "live-cities":
        return _get_live_fallback()
    return _build_annual_fallback(ranking_type)


class _RankingPageParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows = []
        self.current_row = None
        self.captures = []
        self.title_parts = []
        self.last_updated = None
        self.in_title = False

    def handle_starttag(self, tag, attrs):
        attributes = dict(attrs)
        classes = set(attributes.get("class", "").split())

        if tag == "title":
            self.in_title = True

        if self.current_row is None:
            if tag == "a" and ({"rw-p", "location"} & classes):
                self.current_row = {
                    "url": attributes.get("href", ""),
                    "fields": {},
                }
                return
            if tag == "p" and "last-updated" in classes:
                self.captures.append({"tag": tag, "field": "last_updated", "parts": []})
                return
        else:
            field = None
            if "rank" in classes or "location-rank" in classes:
                field = "rank"
            elif "name" in classes or "location-name" in classes:
                field = "name"
            elif "month-aqi" in classes:
                field = "months"
            elif "aqi" in classes:
                field = "value"
            elif "status" in classes:
                field = "status"

            if field:
                self.captures.append({"tag": tag, "field": field, "parts": []})

    def handle_data(self, data):
        if self.in_title:
            self.title_parts.append(data)
        for capture in self.captures:
            capture["parts"].append(data)

    def handle_endtag(self, tag):
        if tag == "title":
            self.in_title = False

        for index in range(len(self.captures) - 1, -1, -1):
            capture = self.captures[index]
            if capture["tag"] == tag:
                self.captures.pop(index)
                value = " ".join("".join(capture["parts"]).split())
                if capture["field"] == "last_updated":
                    self.last_updated = value.replace("Last Updated", "").strip(" :")
                elif self.current_row is not None:
                    self.current_row["fields"].setdefault(capture["field"], []).append(value)
                break

        if tag == "a" and self.current_row is not None:
            self.rows.append(self.current_row)
            self.current_row = None


def _parse_number(value):
    if not value:
        return None
    match = re.search(r"\d+(?:\.\d+)?", value.replace(",", ""))
    if not match:
        return None
    number = float(match.group())
    return int(number) if number.is_integer() else number


def parse_ranking_html(html, ranking_type):
    if ranking_type not in _SOURCE_PAGES:
        raise ValueError(f"Unsupported ranking type: {ranking_type}")

    parser = _RankingPageParser()
    parser.feed(html)
    year_match = re.search(r"\b(20\d{2})\b", " ".join(parser.title_parts))
    entries = []

    for row in parser.rows:
        fields = row["fields"]
        rank_text = next(iter(fields.get("rank", [])), "")
        name = next(iter(fields.get("name", [])), "")
        value_text = next(iter(fields.get("value", [])), "")
        rank_match = re.search(r"\d+", rank_text)
        value = _parse_number(value_text)
        if not rank_match or not name or value is None:
            continue

        source_url = row["url"]
        parsed_url = urlparse(source_url)
        if parsed_url.scheme != "https" or parsed_url.netloc != "www.aqi.in":
            source_url = None

        entries.append({
            "rank": int(rank_match.group()),
            "name": name,
            "value": value,
            "status": next(iter(fields.get("status", [])), None),
            "monthly_values": [
                _parse_number(month_value)
                for month_value in fields.get("months", [])
            ],
            "url": source_url,
        })

    entries.sort(key=lambda entry: entry["rank"])
    return {
        "year": int(year_match.group(1)) if year_match else None,
        "updated_at": parser.last_updated,
        "entries": entries,
    }


def _fetch_aqi_in_rankings(ranking_type):
    source_url = _SOURCE_PAGES.get(ranking_type)
    if source_url is None:
        raise ValueError(f"Unsupported ranking type: {ranking_type}")

    request = Request(
        source_url,
        headers={"User-Agent": "AeroSense AQI Dashboard/1.0"},
    )
    try:
        with urlopen(request, timeout=30) as response:
            html_bytes = response.read(_MAX_PAGE_BYTES + 1)
            if len(html_bytes) > _MAX_PAGE_BYTES:
                raise RankingSourceError("AQI.in ranking page exceeded the supported size.")
    except HTTPError as error:
        raise RankingSourceError(f"AQI.in returned HTTP {error.code}.") from error
    except (URLError, TimeoutError, OSError) as error:
        raise RankingSourceError("Could not retrieve ranking data from AQI.in.") from error

    parsed = parse_ranking_html(html_bytes.decode("utf-8", errors="replace"), ranking_type)
    entries = parsed["entries"][:10]
    if len(entries) < 10:
        raise RankingSourceError("AQI.in returned fewer than 10 valid ranking entries.")
    if ranking_type != "live-cities":
        expected_year = date.today().year - 1
        if parsed["year"] != expected_year:
            raise RankingSourceError(
                f"AQI.in has not published the {expected_year} annual rankings yet."
            )
        if any(len(entry["monthly_values"]) != 12 for entry in entries):
            raise RankingSourceError(
                "AQI.in annual rankings did not include all 12 monthly AQI values."
            )

    return {
        "type": ranking_type,
        "year": parsed["year"],
        "updated_at": parsed["updated_at"],
        "aqi_scale": "AQI (US)",
        "source_name": "AQI.in",
        "source_url": source_url,
        "is_live": ranking_type == "live-cities",
        "entries": entries,
    }


def fetch_global_rankings(ranking_type):
    if ranking_type not in _SOURCE_PAGES:
        raise ValueError(f"Unsupported ranking type: {ranking_type}")
    try:
        return _fetch_aqi_in_rankings(ranking_type)
    except RankingSourceError as primary_error:
        try:
            return _fetch_open_meteo_fallback(ranking_type)
        except RankingSourceError as fallback_error:
            raise RankingSourceError(
                f"AQI.in is unavailable ({primary_error}); "
                f"the Open-Meteo fallback also failed ({fallback_error})."
            ) from fallback_error
