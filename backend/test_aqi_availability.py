import os
import unittest
from unittest.mock import patch

from fastapi import HTTPException

from backend.schemas import ApiInfoResponse, HealthResponse, PredictRequest


class UsAqiAvailabilityTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        with patch.dict(os.environ, {"DATABASE_URL": "sqlite://"}):
            from backend.app import (
                AQI_MODEL_UNAVAILABLE_DETAIL,
                AQI_HISTORY_UNAVAILABLE_DETAIL,
                api_info,
                health_check,
                get_prediction_history,
                predict_24_hours,
                predict_7_days,
                predict_current,
            )

        cls.unavailable_detail = AQI_MODEL_UNAVAILABLE_DETAIL
        cls.history_unavailable_detail = AQI_HISTORY_UNAVAILABLE_DETAIL
        cls.api_info = staticmethod(api_info)
        cls.health_check = staticmethod(health_check)
        cls.endpoints = (predict_current, predict_24_hours, predict_7_days)
        cls.history_endpoint = staticmethod(get_prediction_history)

    def test_prediction_endpoints_do_not_return_unvalidated_aqi(self):
        request = PredictRequest(
            pollutants={
                "PM2.5": 20,
                "PM10": 35,
                "NO2": 8,
                "SO2": 2,
                "CO": 0.3,
                "O3": 16,
            }
        )

        for endpoint in self.endpoints:
            with self.subTest(endpoint=endpoint.__name__):
                with self.assertRaises(HTTPException) as raised:
                    endpoint(request)

                self.assertEqual(raised.exception.status_code, 503)
                self.assertEqual(raised.exception.detail, self.unavailable_detail)

    def test_history_does_not_expose_records_without_scale_metadata(self):
        with self.assertRaises(HTTPException) as raised:
            self.history_endpoint()

        self.assertEqual(raised.exception.status_code, 503)
        self.assertEqual(raised.exception.detail, self.history_unavailable_detail)

    def test_api_contract_declares_provider_us_aqi_scale(self):
        class FakeDatabase:
            def execute(self, _query):
                return None

        health = HealthResponse.model_validate(self.health_check(FakeDatabase()))
        info = ApiInfoResponse.model_validate(self.api_info())

        self.assertEqual(health.aqi_scale, "US_AQI")
        self.assertEqual(health.aqi_status, "provider")
        self.assertEqual(info.aqi_scale, "US_AQI")
        self.assertEqual(info.aqi_status, "provider")


if __name__ == "__main__":
    unittest.main()
