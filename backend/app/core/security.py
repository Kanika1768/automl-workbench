import hashlib
import logging
import secrets
from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import jwt
from argon2.exceptions import InvalidHashError, VerificationError
from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError
from pwdlib.hashers.argon2 import Argon2Hasher

from app.config import get_settings


logger = logging.getLogger(__name__)

password_hasher = PasswordHash(
    (Argon2Hasher(),)
)


# Password security

def hash_password(password: str) -> str:
    """Generate an Argon2id hash for a plaintext password."""
    return password_hasher.hash(password)


def verify_password(
    plain_password: str,
    hashed_password: str
) -> bool:
    """Verify a plaintext password against its stored hash."""
    try:
        return password_hasher.verify(
            plain_password,
            hashed_password
        )

    except (
        UnknownHashError,
        InvalidHashError,
        VerificationError
    ):
        logger.warning(
            "Stored password hash could not be verified."
        )
        return False


# JWT access token security

class InvalidAccessTokenError(Exception):
    """Raised when an access token is invalid."""
    pass


def create_access_token(user_id: UUID) -> str:
    """Generate a signed JWT access token for a user."""

    settings = get_settings()

    now = datetime.now(timezone.utc)

    expires_at = now + timedelta(
        minutes=settings.access_token_expire_minutes
    )

    payload = {
        "sub": str(user_id),
        "iat": now,
        "nbf": now,
        "exp": expires_at,
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "jti": str(uuid4()),
        "token_type": "access"
    }

    return jwt.encode(
        payload,
        settings.jwt_signing_key,
        algorithm=settings.jwt_algorithm
    )


def decode_access_token(token: str) -> UUID:
    """Validate an access token and return its user UUID."""

    settings = get_settings()

    signing_key = settings.jwt_signing_key

    try:
        payload = jwt.decode(
            token,
            signing_key,
            algorithms=[settings.jwt_algorithm],
            issuer=settings.jwt_issuer,
            audience=settings.jwt_audience,
            options={
                "require": [
                    "sub",
                    "iat",
                    "nbf",
                    "exp",
                    "iss",
                    "aud",
                    "jti",
                    "token_type"
                ]
            }
        )

        if payload["token_type"] != "access":
            raise InvalidAccessTokenError(
                "Invalid access token."
            )

        user_id = UUID(payload["sub"])

        UUID(payload["jti"])

        return user_id

    except (
    jwt.InvalidTokenError,
    ValueError,
    TypeError,
    AttributeError,
    OverflowError
    ):
        raise InvalidAccessTokenError(
        "Invalid access token."
        ) from None

# Refresh token security

def generate_refresh_token() -> str:
    """Generate a cryptographically secure opaque refresh token."""
    return secrets.token_urlsafe(32)


def hash_refresh_token(token: str) -> str:
    """Generate a SHA-256 digest for refresh token storage."""
    return hashlib.sha256(
        token.encode("utf-8")
    ).hexdigest()


def get_refresh_token_expiry() -> datetime:
    """Calculate the initial refresh session expiration time."""
    settings = get_settings()

    return datetime.now(timezone.utc) + timedelta(
        days=settings.refresh_token_expire_days
    )