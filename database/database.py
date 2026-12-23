import os
import urllib.parse
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker, declarative_base
from dotenv import load_dotenv

# Load .env file from database directory
BASE_DIR = os.path.dirname(os.path.abspath(__file__))
dotenv_path = os.path.join(BASE_DIR, ".env")
load_dotenv(dotenv_path=dotenv_path)

DB_HOST = os.getenv("DB_HOST")
DB_PORT = os.getenv("DB_PORT", "3306")
DB_USER = os.getenv("DB_USER")
DB_PASSWORD = os.getenv("DB_PASSWORD")
DB_NAME = os.getenv("DB_NAME", "test_db")

def safe_print(msg):
    """Print ASCII-safe messages for Windows terminal compatibility."""
    try:
        print(msg)
    except UnicodeEncodeError:
        print(msg.encode('ascii', errors='ignore').decode('ascii'))

DATABASE_URL = os.getenv("DATABASE_URL")

Base = declarative_base()

def sqlite_fallback():
    sqlite_db_path = os.path.join(BASE_DIR, "fallback_test.db")
    safe_print(f"[Database] Using SQLite fallback ({sqlite_db_path}) for history storage.")
    sqlite_url = f"sqlite:///{sqlite_db_path}"
    return create_engine(sqlite_url, connect_args={"check_same_thread": False}), False

def init_engine():
    """Use explicit database configuration or fall back to local SQLite."""
    if DATABASE_URL:
        try:
            is_mysql_url = DATABASE_URL.startswith("mysql")
            connect_args = {"check_same_thread": False} if DATABASE_URL.startswith("sqlite") else {}
            configured_engine = create_engine(
                DATABASE_URL,
                pool_pre_ping=True,
                connect_args=connect_args,
            )
            with configured_engine.connect():
                pass
            safe_print("[Database] Connected using DATABASE_URL.")
            return configured_engine, is_mysql_url
        except Exception as e:
            safe_print("[Database Notice] Configured DATABASE_URL could not be used; using SQLite fallback.")
            return sqlite_fallback()

    if not all((DB_HOST, DB_USER, DB_PASSWORD)):
        safe_print("[Database Notice] MySQL configuration is incomplete; using SQLite fallback.")
        return sqlite_fallback()

    try:
        encoded_user = urllib.parse.quote_plus(DB_USER)
        encoded_password = urllib.parse.quote_plus(DB_PASSWORD)
        mysql_database_url = (
            f"mysql+pymysql://{encoded_user}:{encoded_password}"
            f"@{DB_HOST}:{DB_PORT}/{DB_NAME}"
        )
        engine = create_engine(
            mysql_database_url,
            pool_pre_ping=True,
            pool_recycle=3600
        )
        with engine.connect():
            pass

        safe_print(f"[Database] Connected to MySQL database `{DB_NAME}` as `{DB_USER}` successfully!")
        return engine, True
    except Exception as e:
        safe_print("[Database Notice] MySQL connection failed; using SQLite fallback.")
        return sqlite_fallback()

engine, is_mysql = init_engine()
SessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine)

def get_db():
    """FastAPI Dependency for database sessions."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
