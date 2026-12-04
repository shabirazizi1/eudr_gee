import os
from urllib.parse import quote_plus
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

GEE_PROJECT = os.getenv("GEE_PROJECT", "")
USE_MOCK_GEE = os.getenv("USE_MOCK_GEE", "false").lower() == "true"
ALLOW_MOCK_FALLBACK = os.getenv("ALLOW_MOCK_FALLBACK", "true").lower() == "true"
HANSEN_ASSET = os.getenv("HANSEN_ASSET", "UMD/hansen/global_forest_change_2024_v1_12")
CUTOFF_YEAR = int(os.getenv("CUTOFF_YEAR", "2020"))
# DB_URL wins if set; else PostgreSQL from POSTGRES_* (Docker: host "db"); else local SQLite.
_PG_USER = os.getenv("POSTGRES_USER")
DB_URL = os.getenv("DB_URL") or (
    f"postgresql+psycopg://{quote_plus(_PG_USER)}:{quote_plus(os.getenv('POSTGRES_PASSWORD', ''))}"
    f"@{os.getenv('POSTGRES_HOST', 'localhost')}:{os.getenv('POSTGRES_PORT', '5432')}"
    f"/{os.getenv('POSTGRES_DB', _PG_USER)}"
    if _PG_USER else f"sqlite:///{BASE_DIR / 'eudr.db'}"
)
FRONTEND_URL = os.getenv("FRONTEND_URL", "http://localhost:5173")  # for QR codes / links in PDFs
UPLOADS_DIR = Path(os.getenv("UPLOADS_DIR", str(BASE_DIR / "uploads")))
CONSENT_PHOTOS_DIR = UPLOADS_DIR / "consent"  # gitignored; served only via /api/farms/{id}/consent_photo
YIELD_KG_PER_HA = float(os.getenv("YIELD_KG_PER_HA", "600"))  # mass-balance capacity factor (issue #6)
DEFAULT_SEASON = os.getenv("DEFAULT_SEASON", "2026/27")
