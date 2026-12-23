# Airwise Setup, Configuration & Deployment Guide

This document provides setup instructions for the **AeroSense AQI API and interview frontend**. The frontend in this checkout is intentionally redesigned and is not the production website UI.

---

## 📋 Prerequisites & Requirements

Before proceeding with installation, ensure your environment meets the following software requirements:

- **Operating System**: Windows 10/11, macOS, or Linux (Ubuntu 20.04+)
- **Python Runtime**: Python 3.10, 3.11, 3.12, 3.13, or 3.14
- **Frontend Runtime**: Node.js and npm
- **Database Engine**: MySQL Server 8.0+ (optional; SQLite fallback is used without explicit credentials)
- **Web Server / Reverse Proxy** *(Optional)*: Nginx 1.20+
- **Package Manager**: `pip` (Python) and `winget` (Windows) or `apt` (Linux)

---

## 🚀 Step 1: Environment & Dependency Installation

### 1. Clone the Repository

```bash
git clone https://github.com/<owner>/<repository>.git
cd <repository>
```

### 2. Create a Python Virtual Environment (Recommended)

```bash
# Windows
python -m venv venv
venv\Scripts\activate

# Linux / macOS
python3 -m venv venv
source venv/bin/activate
```

### 3. Install Required Dependencies

```bash
pip install -r backend/requirements.txt
```

---

## 🛢️ Step 2: MySQL Database Setup

On startup, the API creates its tables in the configured database. Create the database and a dedicated application user before configuring the API; the app does not need database-server administrator privileges. Without MySQL credentials, it uses the local SQLite fallback.

### 1. Ensure MySQL Server is Running

Ensure MySQL Server is active on port `3306`:
```bash
# Windows PowerShell
Get-Service -Name MySQL*

# Linux
sudo systemctl status mysql
```

### 2. Configure Credentials in `database/.env`

Create the database and a dedicated user using a MySQL administrator account. Restrict the user to the application database and, where possible, to the application host. For example:

```sql
CREATE DATABASE aqi_db CHARACTER SET utf8mb4;
CREATE USER 'airwise_app'@'localhost' IDENTIFIED BY 'replace-with-a-unique-password';
GRANT SELECT, INSERT, UPDATE, DELETE, CREATE, ALTER, INDEX
ON aqi_db.* TO 'airwise_app'@'localhost';
```

Use an appropriate host instead of `localhost` if the API connects remotely; avoid `%` unless required. Configure `database/.env` with the dedicated application account (never the MySQL root account):

```env
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=your_mysql_user
DB_PASSWORD=your_mysql_password
DB_NAME=aqi_db
```

> **Note**: MySQL is used only when credentials are explicitly configured. The database must already exist. If credentials are missing or the server is unavailable, the system falls back to SQLite (`database/fallback_aqi.db`).

---

## 🏃 Step 3: Running the Full Application

Run the backend and frontend in **separate terminals**.

### 1. Start the FastAPI backend

From the project root:

```bash
python -m uvicorn backend.app:app --host 127.0.0.1 --port 8000 --reload
```

- **Base URL**: `http://127.0.0.1:8000`
- **Interactive Swagger Documentation**: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)
- **ReDoc API Documentation**: [http://127.0.0.1:8000/redoc](http://127.0.0.1:8000/redoc)
- **Health Verification**: [http://127.0.0.1:8000/health](http://127.0.0.1:8000/health)

### 2. Start the React frontend

In another terminal:

```bash
cd frontend
npm install
npm run dev -- --host 127.0.0.1
```

On Windows PowerShell, use `npm.cmd` instead of `npm` if script execution blocks the npm PowerShell shim.

- **Dashboard**: [http://127.0.0.1:5173](http://127.0.0.1:5173)
- The frontend defaults to the API at `http://127.0.0.1:8000`. Set `VITE_API_BASE_URL` in `frontend/.env.local` to use another backend URL.
- The backend allows local Vite origins by default. For a deployed frontend, set `CORS_ORIGINS` to a comma-separated allowlist of exact origins (for example, `https://airwise.example.com`); avoid wildcard origins when credentials are enabled.
- The interview frontend demonstrates location search, optional browser geolocation, current weather, pollutant readings, and hourly plus seven-day CPCB-style AQI estimates. It uses Open-Meteo modelled pollutant concentrations and CPCB breakpoints with 24-hour/8-hour averaging windows; these are estimates, not CPCB station readings. Periods without sufficient pollutant data remain unavailable. BigDataCloud resolves coordinates to a place name; India Post and Zippopot support Indian PIN lookups. Browser geolocation requires HTTPS or localhost, and location/search data is shared with the relevant services. This compact interface intentionally does not include the production site's full UI/UX. The FastAPI health endpoint still reports separate legacy US_AQI metadata.
- Legacy model predictions and historical records remain unavailable because their AQI scale is unverified. The dashboard displays provider forecasts directly and does not present model estimates as Open-Meteo AQI.

### 3. Direct HTTPS Uvicorn Server (SSL)

To run FastAPI with direct SSL/TLS encryption:

```bash
python backend/run_https.py
```

- **HTTPS Base URL**: [https://127.0.0.1:8443](https://127.0.0.1:8443)
- **HTTPS Swagger Documentation**: [https://127.0.0.1:8443/docs](https://127.0.0.1:8443/docs)

---

## 🛡️ Step 4: Nginx Production Reverse Proxy Setup

Nginx can be used as a front-facing SSL reverse proxy that terminates TLS on port 8443/443 and forwards traffic to the internal Uvicorn server on port 8000.

### 1. Generate SSL Certificates (If Needed)

```bash
python nginx/generate_cert.py
```

This creates `nginx/cert.pem` and `nginx/key.pem`.

### 2. Launch Nginx with Custom Configuration

```bash
# Windows
nginx -c C:/Users/indrajit/Desktop/project-final/nginx/nginx.conf

# Linux
sudo nginx -c /path/to/project-final/nginx/nginx.conf
```

---

## 🌍 Step 5: Global Access (Outside Local Network)

To make your API accessible to users outside your local network without port forwarding:

### Option A: Using Localtunnel
```bash
npx localtunnel --port 8000
```
*Provides a public HTTPS URL (e.g., `https://<subdomain>.loca.lt`).*

### Option B: Using Cloudflare Tunnel
```bash
cloudflared tunnel --url http://127.0.0.1:8000
```
*Provides a direct, zero-interstitial HTTPS URL (e.g., `https://<subdomain>.trycloudflare.com`).*

---

## 🧪 Step 6: Testing & Verification

Run the automated API test suite:

```bash
python backend/test_fastapi.py
```

Expected Output:
```text
Status Code: 200
Health Check: {'status': 'healthy', 'model_loaded': True, 'database_status': 'SQLite fallback connected', 'aqi_scale': 'US_AQI', 'aqi_status': 'provider'}
Prediction Result: {'aqi': 85, 'level': 'Moderate', 'color': '#FFFF00'}
✅ API Verification Passed Successfully!
```

## To run the backend
py -m venv venv
.\venv\Scripts\Activate.ps1
py -m pip install -r backend\requirements.txt
py -m uvicorn backend.app:app --host 127.0.0.1 --port 8000 --reload

# To run the frontend
cd "C:\Users\Devojyoti Das\OneDrive\Desktop\airwise-devlopment\frontend"
npm.cmd install
npm.cmd run dev -- --host 127.0.0.1