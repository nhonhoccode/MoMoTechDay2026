#!/usr/bin/env bash
set -euo pipefail

echo "[entrypoint] Waiting for PostgreSQL…"
python - <<'PY'
import time, sys
from sqlalchemy import create_engine, text
from app.core.config import settings

for attempt in range(60):
    try:
        create_engine(settings.database_url).connect().execute(text("SELECT 1"))
        print("[entrypoint] Database is ready.")
        sys.exit(0)
    except Exception as exc:
        print(f"[entrypoint] waiting ({attempt + 1}/60): {type(exc).__name__}")
        time.sleep(2)
print("[entrypoint] Database never became ready.", file=sys.stderr)
sys.exit(1)
PY

echo "[entrypoint] Running migrations…"
alembic upgrade head

echo "[entrypoint] Starting API…"
exec "$@"
