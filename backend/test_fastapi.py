import urllib.request
import json

BASE_URL = "http://127.0.0.1:8000"

def safe_print(msg):
    try:
        print(msg)
    except UnicodeEncodeError:
        print(msg.encode('ascii', errors='ignore').decode('ascii'))

def make_request(url, method="GET", data=None):
    req = urllib.request.Request(url, method=method)
    req.add_header('Content-Type', 'application/json')
    body = json.dumps(data).encode('utf-8') if data else None
    try:
        with urllib.request.urlopen(req, data=body) as response:
            res_body = response.read().decode('utf-8')
            return response.status, json.loads(res_body)
    except urllib.error.HTTPError as e:
        res_body = e.read().decode('utf-8')
        return e.code, json.loads(res_body)

def test_api():
    safe_print("[TEST] Testing FastAPI AQI Server...")
    
    # 1. Health check
    try:
        status, data = make_request(f"{BASE_URL}/health")
        if status != 200 or data.get("aqi_scale") != "US_AQI" or data.get("aqi_status") != "provider":
            safe_print(f"[ERROR] /health contract mismatch: {status} -> {data}")
        else:
            safe_print(f"[SUCCESS] /health status: {status} -> {data}")
    except Exception as e:
        safe_print(f"[ERROR] Could not connect to /health: {e}")
        return

    # 2. API Info
    status, data = make_request(f"{BASE_URL}/info")
    if status != 200 or data.get("aqi_scale") != "US_AQI" or data.get("aqi_status") != "provider":
        safe_print(f"[ERROR] /info contract mismatch: {status} -> {data}")
    else:
        safe_print(f"[SUCCESS] /info status: {status} -> {data}")

    # Sample payload
    payload = {
        "pollutants": {
            "PM2.5": 36.0,
            "PM10": 64.0,
            "NO2": 8.0,
            "SO2": 2.0,
            "CO": 0.303,
            "O3": 0.016
        }
    }

    # 3. Legacy model endpoints remain disabled; the frontend uses Open-Meteo directly.
    for path in ("/predict", "/24hours", "/7days"):
        status, data = make_request(f"{BASE_URL}{path}", method="POST", data=payload)
        if status == 503 and "Open-Meteo provider-reported US_AQI" in data.get("detail", ""):
            safe_print(f"[EXPECTED] {path} legacy model disabled; dashboard uses Open-Meteo.")
        else:
            safe_print(f"[ERROR] {path} returned unexpected response: {status} -> {data}")

    # 4. Legacy history must not be presented as US_AQI.
    status, data = make_request(f"{BASE_URL}/history")
    if status == 503 and "no verified AQI-scale metadata" in data.get("detail", ""):
        safe_print("[EXPECTED] /history unavailable until stored scales are verified.")
    else:
        safe_print(f"[ERROR] /history returned unexpected response: {status} -> {data}")

if __name__ == "__main__":
    test_api()
