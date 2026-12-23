# AeroSense interview frontend

This React + Vite frontend is an intentionally different, code-review build. It
does not reproduce the production site's visual design or full feature set. It
retains the live air-quality data path and CPCB-style calculations so the
location, data handling, and estimate-labeling code can be reviewed without
publishing the production UI.

The frontend calls the FastAPI service at `http://127.0.0.1:8000` by default.
Override the API URL by copying `.env.example` to `.env.local` and setting
`VITE_API_BASE_URL`.

Run the development server from this directory:

```powershell
npm.cmd install
npm.cmd run dev
```

The interview UI lets the user choose when to request browser geolocation or
search for a city, area, or Indian six-digit PIN code. Geolocation requires
HTTPS or localhost. Location/search data is sent to the relevant external
services. Air-quality and weather readings refresh hourly while a location is
selected.

The AQI data path derives a CPCB-style estimate from hourly Open-Meteo
pollutants. PM2.5, PM10, NO2, and SO2 use rolling 24-hour averages; CO and O3
use rolling 8-hour averages. A reading is shown only when at least three valid
sub-indices are available, including PM2.5 or PM10. Current and forecast
values are modelled estimates, not official CPCB station readings. Missing
values remain unavailable instead of being filled in. The category bands and
sub-index breakpoints follow the
[CPCB AQI framework](https://airquality.cpcb.gov.in/); pollutant input data
comes from the [Open-Meteo Air Quality API](https://open-meteo.com/en/docs/air-quality-api).
Weather errors are reported separately so they do not prevent AQI readings
from loading. Legacy backend model endpoints remain unavailable because
their AQI scale and forecast targets are unverified.
