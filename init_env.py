"""Initialize local settings exactly once. Never regenerate keys over existing data."""
import os
import secrets
from pathlib import Path

root = Path(__file__).resolve().parent
if (root / "db.sqlite3").exists():
    raise SystemExit("Existing database found. Restore the matching .env from backup.")
with open(root / ".env", "x", opener=lambda name, flags: os.open(name, flags, 0o600)) as file:
    file.write(f"DJANGO_SECRET_KEY={secrets.token_urlsafe(64)}\n")
    file.write(f"DATA_KEY={secrets.token_hex(32)}\n")
    file.write("GEMINI_API_KEY=\nGEMINI_MODEL=gemini-3.1-flash-lite\n")
    file.write("OPENAI_API_KEY=\nOPENAI_MODEL=gpt-4.1-mini\n")
    file.write("BEDROCK_REGION=\nBEDROCK_GUARDRAIL_ID=\nBEDROCK_GUARDRAIL_VERSION=\n")
