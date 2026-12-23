#backend
# Terminal 1 — from the project folder
#.\venv\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000

#frontend

# Terminal 2
#cd frontend
#npm.cmd run dev -- --host 127.0.0.1

# AeroSense AQI Project

An air-quality project with a FastAPI backend and React frontend. The frontend in this repository is only different from the original website; it retains the live pollutant data path and AQI calculation logic but is not a pixel-identical copy or complete production frontend. The original website is available at <https://aerosense-dashboard.onrender.com/>.

## Run locally

If using MySQL, create the application database and a dedicated, least-privilege account first, then configure `database/.env`; without explicit credentials, the backend uses its SQLite fallback. See [SETUP.md](SETUP.md) for the MySQL setup. Configure `CORS_ORIGINS` for non-local frontend deployments.

### Backend

From the project root, in a terminal:

```powershell
python -m venv venv
.\venv\Scripts\python.exe -m pip install -r backend\requirements.txt
.\venv\Scripts\python.exe -m uvicorn backend.app:app --host 127.0.0.1 --port 8000
```

### Frontend

In a second terminal:

```powershell
cd frontend
npm.cmd install
npm.cmd run dev -- --host 127.0.0.1
```

Open the dashboard at <http://127.0.0.1:5173>. The API health check is at <http://127.0.0.1:8000/health>, and interactive API docs are at <http://127.0.0.1:8000/docs>.

The dashboard calculates a CPCB-style AQI from Open-Meteo modelled pollutant concentrations using CPCB pollutant breakpoints and the prescribed 24-hour and 8-hour averaging windows. The current value and 24-hour and seven-day forecasts are modelled estimates, not CPCB station readings. Values refresh hourly in the selected location's timezone, and periods without enough pollutant data remain unavailable. The dashboard can detect the user's location or search for a city, area, or Indian six-digit PIN code. Legacy backend model predictions and historical values remain disabled because their AQI scale is unverified; the backend health endpoint continues to report its legacy US_AQI metadata. Location/PIN lookups require internet access; browser geolocation requires HTTPS or localhost, and location/search data is shared with the relevant services.

The backend rankings endpoint provides live city rankings plus annual city and country rankings. AQI.in is the primary source; if its ranking data is unavailable or fails validation, the API falls back to Open-Meteo. Fallback live rankings compare a curated set of 60 cities, and fallback annual country averages combine three monitored cities per country using the previous year's hourly US AQI. Open-Meteo values are modelled grid estimates, not station readings; fallback responses include Open-Meteo and CAMS attribution. Rankings use AQI (US), separately from the interview frontend's CPCB-style AQI view.

For detailed setup and deployment instructions, see [SETUP.md](SETUP.md). Frontend-specific settings are documented in [frontend/README.md](frontend/README.md).

## License

No license is granted for this project's original code or branding. Third-party materials retain their respective licenses; contact the project owner before reuse.
