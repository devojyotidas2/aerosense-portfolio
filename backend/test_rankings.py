import unittest
from unittest.mock import patch

from backend.rankings import (
    CityLocation,
    RankingSourceError,
    _build_annual_fallback,
    _build_annual_country_stats,
    _build_live_fallback,
    _summarize_annual_city,
    fetch_global_rankings,
    parse_ranking_html,
)


class RankingParserTests(unittest.TestCase):
    def test_parses_live_city_ranking_and_update_time(self):
        html = """
        <title>Real-time Most Polluted Cities 2026</title>
        <p class="last-updated">Last Updated: <!-- -->: <!-- -->21 Dec 2026, 05:45 AM</p>
        <a class="rw-g rw-p" href="https://www.aqi.in/in/dashboard/india/delhi">
          <p class="rank">1<!-- -->.</p>
          <p class="name"><span>Delhi, India</span></p>
          <p class="aqi">349</p>
          <p class="status">Hazardous</p>
        </a>
        """

        result = parse_ranking_html(html, "live-cities")

        self.assertEqual(result["year"], 2026)
        self.assertEqual(result["updated_at"], "21 Dec 2026, 05:45 AM")
        self.assertEqual(result["entries"][0], {
            "rank": 1,
            "name": "Delhi, India",
            "value": 349,
            "status": "Hazardous",
            "monthly_values": [],
            "url": "https://www.aqi.in/in/dashboard/india/delhi",
        })

    def test_parses_annual_average_and_rejects_non_source_links(self):
        html = """
        <title>World's Most Polluted Cities 2025</title>
        <a class="location" href="https://example.com/city">
          <p class="location-rank">1<!-- -->.</p>
          <div class="location-name"><p>Ghaziabad, India</p></div>
          <div class="latest-year-avg-aqi"><div class="aqi">183</div></div>
          <div class="month-aqi">198</div>
          <div class="month-aqi">154</div>
          <div class="month-aqi">146</div>
          <div class="month-aqi">148</div>
          <div class="month-aqi">132</div>
          <div class="month-aqi">120</div>
          <div class="month-aqi">86</div>
          <div class="month-aqi">91</div>
          <div class="month-aqi">100</div>
          <div class="month-aqi">213</div>
          <div class="month-aqi">389</div>
          <div class="month-aqi">420</div>
        </a>
        """

        result = parse_ranking_html(html, "annual-cities")

        self.assertEqual(result["year"], 2025)
        self.assertEqual(result["entries"][0]["value"], 183)
        self.assertEqual(result["entries"][0]["monthly_values"], [
            198, 154, 146, 148, 132, 120, 86, 91, 100, 213, 389, 420,
        ])
        self.assertIsNone(result["entries"][0]["url"])

    def test_rejects_unknown_ranking_type(self):
        with self.assertRaises(ValueError):
            parse_ranking_html("", "unknown")

    def test_prefers_aqi_in_and_does_not_call_fallback_on_success(self):
        primary_result = {"source_name": "AQI.in"}
        with (
            patch("backend.rankings._fetch_aqi_in_rankings", return_value=primary_result),
            patch("backend.rankings._fetch_open_meteo_fallback") as fallback,
        ):
            result = fetch_global_rankings("live-cities")

        self.assertEqual(result, primary_result)
        fallback.assert_not_called()

    def test_uses_open_meteo_when_aqi_in_fails(self):
        fallback_result = {"source_name": "Open-Meteo fallback"}
        with (
            patch(
                "backend.rankings._fetch_aqi_in_rankings",
                side_effect=RankingSourceError("primary unavailable"),
            ),
            patch(
                "backend.rankings._fetch_open_meteo_fallback",
                return_value=fallback_result,
            ) as fallback,
        ):
            result = fetch_global_rankings("annual-cities")

        self.assertEqual(result, fallback_result)
        fallback.assert_called_once_with("annual-cities")

    def test_reports_both_sources_when_they_fail(self):
        with (
            patch(
                "backend.rankings._fetch_aqi_in_rankings",
                side_effect=RankingSourceError("primary unavailable"),
            ),
            patch(
                "backend.rankings._fetch_open_meteo_fallback",
                side_effect=RankingSourceError("fallback unavailable"),
            ),
        ):
            with self.assertRaisesRegex(
                RankingSourceError,
                "AQI.in is unavailable.*Open-Meteo fallback also failed",
            ):
                fetch_global_rankings("live-cities")

    def test_live_fallback_sorts_readings_and_adds_us_aqi_status(self):
        cities = [
            CityLocation(f"City {index}", "Country", 1.0, float(index))
            for index in range(11)
        ]
        city_responses = [
            (city, {"current": {"us_aqi": 45 + index * 15, "time": "2026-12-21T12:00"}})
            for index, city in enumerate(cities)
        ]
        with (
            patch("backend.rankings.CITY_LOCATIONS", cities),
            patch("backend.rankings._fetch_open_meteo_for_cities", return_value=city_responses),
        ):
            result = _build_live_fallback()

        self.assertEqual(len(result["entries"]), 10)
        self.assertEqual(result["entries"][0]["name"], "City 10, Country")
        self.assertEqual(result["entries"][0]["status"], "Unhealthy")
        self.assertEqual(result["entries"][0]["rank"], 1)

    def test_annual_fallback_computes_monthly_and_country_averages(self):
        city = CityLocation("Example City", "Example Country", 1.0, 1.0)
        summary = _summarize_annual_city(city, {
            "hourly": {
                "time": [
                    "2025-01-01T00:00",
                    "2025-01-01T01:00",
                    "2025-02-01T00:00",
                ],
                "us_aqi": [100, 200, 300],
            },
        })
        country_stats = _build_annual_country_stats([
            {
                "name": "City A, Example Country",
                "country": "Example Country",
                "value": 100,
                "monthly_values": [80, 100] + [None] * 10,
            },
            {
                "name": "City B, Example Country",
                "country": "Example Country",
                "value": 200,
                "monthly_values": [120, 200] + [None] * 10,
            },
        ])

        self.assertEqual(summary["value"], 200)
        self.assertEqual(summary["monthly_values"][:2], [150, 300])
        self.assertEqual(len(summary["monthly_values"]), 12)
        self.assertEqual(country_stats[0]["value"], 150)
        self.assertEqual(country_stats[0]["monthly_values"][:2], [100, 150])

    def test_annual_fallback_returns_sorted_top_ten_for_both_views(self):
        city_stats = tuple(
            {
                "name": f"City {index}, Country {index}",
                "country": f"Country {index}",
                "value": index,
                "monthly_values": [index] * 12,
            }
            for index in range(10)
        )
        with patch("backend.rankings._get_annual_city_stats", return_value=city_stats):
            cities = _build_annual_fallback("annual-cities")
            countries = _build_annual_fallback("annual-countries")

        self.assertEqual(len(cities["entries"]), 10)
        self.assertEqual(cities["entries"][0]["name"], "City 9, Country 9")
        self.assertEqual(len(cities["entries"][0]["monthly_values"]), 12)
        self.assertEqual(len(countries["entries"]), 10)
        self.assertEqual(countries["entries"][0]["name"], "Country 9")


if __name__ == "__main__":
    unittest.main()
