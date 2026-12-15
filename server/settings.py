
import os
from pathlib import Path

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env", interpolate=False)

# --------------------------------------------------
# Application secrets
# --------------------------------------------------

SECRET_KEY = os.environ["DJANGO_SECRET_KEY"]

DATA_KEY = bytes.fromhex(os.environ["DATA_KEY"])

if len(DATA_KEY) != 32:
    raise ValueError("DATA_KEY must be a hex-encoded 32-byte key.")

# --------------------------------------------------
# LLM and model configuration
# --------------------------------------------------

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-3.1-flash-lite")

OPENAI_API_KEY = os.getenv("OPENAI_API_KEY", "").strip()
OPENAI_MODEL = os.getenv("OPENAI_MODEL", "gpt-4.1-mini")

MODEL_PATH = Path(
    os.getenv(
        "VIT_WEIGHTS",
        BASE_DIR / "notebooks/results/models/best_vit_small.pth"
    )
)

# --------------------------------------------------
# Host configuration
# --------------------------------------------------

DEBUG = False

ALLOWED_HOSTS = [
    host.strip()
    for host in os.getenv(
        "ALLOWED_HOSTS", "localhost,127.0.0.1,[::1]"
    ).split(",")
    if host.strip()
]

# --------------------------------------------------
# HTTPS and production security
# --------------------------------------------------

HTTPS_ENABLED = os.getenv("HTTPS", "0") == "1"

# Recognize HTTPS requests forwarded by Nginx.
SECURE_PROXY_SSL_HEADER = (
    "HTTP_X_FORWARDED_PROTO",
    "https"
)

SECURE_SSL_REDIRECT = HTTPS_ENABLED

SESSION_COOKIE_SECURE = HTTPS_ENABLED
CSRF_COOKIE_SECURE = HTTPS_ENABLED

CSRF_TRUSTED_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CSRF_TRUSTED_ORIGINS", ""
    ).split(",")
    if origin.strip()
]

# HTTP Strict Transport Security
# Start with one hour before increasing the duration.
SECURE_HSTS_SECONDS = 3600 if HTTPS_ENABLED else 0
SECURE_HSTS_INCLUDE_SUBDOMAINS = False
SECURE_HSTS_PRELOAD = False

SECURE_CONTENT_TYPE_NOSNIFF = True
SECURE_REFERRER_POLICY = "same-origin"

X_FRAME_OPTIONS = "DENY"

# --------------------------------------------------
# Session and CSRF security
# --------------------------------------------------

SESSION_EXPIRE_AT_BROWSER_CLOSE = True

SESSION_COOKIE_HTTPONLY = True
SESSION_COOKIE_SAMESITE = "Strict"

CSRF_COOKIE_SAMESITE = "Strict"
CSRF_FAILURE_VIEW = "studies.views.csrf_failure"

# --------------------------------------------------
# Installed applications
# --------------------------------------------------

INSTALLED_APPS = [
    "django.contrib.auth",
    "django.contrib.contenttypes",
    "django.contrib.sessions",
    "studies",
]

# --------------------------------------------------
# Middleware
# --------------------------------------------------

MIDDLEWARE = [
    "django.middleware.security.SecurityMiddleware",
    "whitenoise.middleware.WhiteNoiseMiddleware",
    "server.middleware.ProtectResponses",
    "django.contrib.sessions.middleware.SessionMiddleware",
    "django.middleware.common.CommonMiddleware",
    "django.middleware.csrf.CsrfViewMiddleware",
    "django.contrib.auth.middleware.AuthenticationMiddleware",
    "django.middleware.clickjacking.XFrameOptionsMiddleware",
]

ROOT_URLCONF = "server.urls"
WSGI_APPLICATION = "server.wsgi.application"

# --------------------------------------------------
# Static files
# --------------------------------------------------

STATIC_URL = "/assets/"
STATIC_ROOT = BASE_DIR / "frontend/dist/assets"

# --------------------------------------------------
# Database
# --------------------------------------------------

DATABASES = {
    "default": {
        "ENGINE": "django.db.backends.sqlite3",
        "NAME": Path(
            os.getenv("SQLITE_PATH", BASE_DIR / "db.sqlite3")
        ),
    }
}

# --------------------------------------------------
# Secure image uploads
# --------------------------------------------------

# Keep accepted image uploads in memory, never in
# unencrypted temporary files.

MAX_IMAGE_BYTES = 10 * 1024 * 1024

FILE_UPLOAD_MAX_MEMORY_SIZE = MAX_IMAGE_BYTES + 65536

FILE_UPLOAD_HANDLERS = [
    "django.core.files.uploadhandler.MemoryFileUploadHandler"
]

DATA_UPLOAD_MAX_NUMBER_FILES = 1
DATA_UPLOAD_MAX_MEMORY_SIZE = 65536

# --------------------------------------------------
# Password security
# --------------------------------------------------

PASSWORD_HASHERS = [
    "django.contrib.auth.hashers.Argon2PasswordHasher"
]

AUTH_PASSWORD_VALIDATORS = [
    {"NAME": "django.contrib.auth.password_validation." + name}
    for name in (
        "UserAttributeSimilarityValidator",
        "MinimumLengthValidator",
        "CommonPasswordValidator",
        "NumericPasswordValidator",
    )
]

# --------------------------------------------------
# General configuration
# --------------------------------------------------

DEFAULT_AUTO_FIELD = "django.db.models.BigAutoField"

TIME_ZONE = "UTC"
USE_TZ = True

# --------------------------------------------------
# Amazon Bedrock Guardrails
# --------------------------------------------------

# Chat must have a published policy.
# Never silently bypass checks on AWS errors.

BEDROCK_REGION = os.getenv("BEDROCK_REGION", "").strip()

BEDROCK_GUARDRAIL_ID = os.getenv(
    "BEDROCK_GUARDRAIL_ID", ""
).strip()

BEDROCK_GUARDRAIL_VERSION = os.getenv(
    "BEDROCK_GUARDRAIL_VERSION", ""
).strip()
