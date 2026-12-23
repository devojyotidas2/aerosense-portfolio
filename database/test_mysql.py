import os
from pathlib import Path

import pymysql
from dotenv import load_dotenv


BASE_DIR = Path(__file__).resolve().parent
load_dotenv(BASE_DIR / ".env")

DB_HOST = os.getenv("DB_HOST")
DB_PORT = int(os.getenv("DB_PORT", "3306"))
DB_USER = os.getenv("DB_USER")
DB_PASSWORD = os.getenv("DB_PASSWORD")
DB_NAME = os.getenv("DB_NAME", "test_db")

if not all((DB_HOST, DB_USER, DB_PASSWORD)):
    raise SystemExit("Set DB_HOST, DB_USER, and DB_PASSWORD in database/.env first.")

connection = pymysql.connect(
    host=DB_HOST,
    port=DB_PORT,
    user=DB_USER,
    password=DB_PASSWORD,
    database=DB_NAME,
    connect_timeout=3,
)
try:
    with connection.cursor() as cursor:
        cursor.execute("SELECT 1")
    print(f"MySQL connection to {DB_HOST}:{DB_PORT}/{DB_NAME} succeeded.")
finally:
    connection.close()
