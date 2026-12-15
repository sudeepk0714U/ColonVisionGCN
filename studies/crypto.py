import hashlib
import hmac
import json
import secrets

from cryptography.hazmat.primitives.ciphers.aead import AESGCM
from django.conf import settings


def login_id(email):
    # Separate, keyed lookup index. Django's username never contains the email.
    return hmac.new(settings.SECRET_KEY.encode(), b"email:" + email.encode(), hashlib.sha256).hexdigest()


def seal(context, value):
    nonce = secrets.token_bytes(12)
    return nonce + AESGCM(settings.DATA_KEY).encrypt(nonce, json.dumps(value).encode(), context.encode())


def unseal(context, data):
    return json.loads(AESGCM(settings.DATA_KEY).decrypt(data[:12], data[12:], context.encode()))


def recovery_code(user):
    """A 160-bit backup credential that rotates whenever the password hash changes."""
    import base64

    message = f"colonxai:recovery:v1:{user.pk}:{user.username}:{user.password}"
    digest = hmac.digest(settings.SECRET_KEY.encode(), message.encode(), "sha256")
    code = base64.b32encode(digest[:20]).decode()
    return "-".join(code[i:i + 4] for i in range(0, len(code), 4))
