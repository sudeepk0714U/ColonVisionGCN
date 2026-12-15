"""Enforce the same Bedrock policy independently of the chat provider."""

import hashlib
import logging
import re
from functools import lru_cache

import boto3
from botocore.config import Config
from botocore.exceptions import BotoCoreError, ClientError
from django.conf import settings

logger = logging.getLogger(__name__)


class Unavailable(Exception):
    """No reliable decision was returned. Do not forward or save the text."""


class Blocked(Exception):
    """Bedrock intervened. Do not expose the matched data or assessments."""

    def __init__(self, source):
        self.source = source
        super().__init__(source)


def policy_id():
    region = settings.BEDROCK_REGION
    identifier = settings.BEDROCK_GUARDRAIL_ID
    version = settings.BEDROCK_GUARDRAIL_VERSION
    if not region or not identifier or not re.fullmatch(r"[1-9][0-9]{0,7}", version):
        return None
    return hashlib.sha256(f"{region}/{identifier}/{version}".encode()).hexdigest()


@lru_cache(maxsize=2)
def client(region):
    return boto3.client("bedrock-runtime", region_name=region, config=Config(
        connect_timeout=4, read_timeout=10, retries={"mode": "standard", "total_max_attempts": 2},
    ))


def check(text, source):
    if not policy_id() or source not in ("INPUT", "OUTPUT") or not text.strip():
        raise Unavailable()
    try:
        result = client(settings.BEDROCK_REGION).apply_guardrail(
            guardrailIdentifier=settings.BEDROCK_GUARDRAIL_ID,
            guardrailVersion=settings.BEDROCK_GUARDRAIL_VERSION,
            source=source,
            content=[{"text": {"text": text, "qualifiers": ["guard_content"]}}],
        )
    except (BotoCoreError, ClientError) as exc:
        code = exc.response["Error"]["Code"] if isinstance(exc, ClientError) else type(exc).__name__
        logger.warning("Bedrock guardrail %s check failed (%s)", source, code)
        raise Unavailable() from None
    if not isinstance(result, dict):
        raise Unavailable()
    if result.get("action") == "GUARDRAIL_INTERVENED":
        raise Blocked(source)
    if result.get("action") != "NONE":
        raise Unavailable()
