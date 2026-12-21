
from datetime import datetime, timezone

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.security import hash_refresh_token
from app.models import RefreshSession

from app.schemas.auth import (
    BrowserTokenResponse,
    TokenResponse,
    RefreshRequest,
    LogoutRequest
)

from app.services.auth import InvalidRefreshTokenError


def get_remaining_session_lifetime(
    db: Session,
    refresh_token: str
) -> int:
    """Return the remaining lifetime of an active refresh session."""

    token_hash = hash_refresh_token(refresh_token)

    expires_at = db.execute(
        select(RefreshSession.expires_at)
        .where(
            RefreshSession.token_hash == token_hash,
            RefreshSession.used_at.is_(None),
            RefreshSession.revoked_at.is_(None)
        )
    ).scalar_one_or_none()

    if expires_at is None:
        raise InvalidRefreshTokenError(
            "Invalid refresh token."
        )

    remaining_seconds = int(
        (
            expires_at - datetime.now(timezone.utc)
        ).total_seconds()
    )

    if remaining_seconds <= 0:
        raise InvalidRefreshTokenError(
            "Invalid refresh token."
        )

    return remaining_seconds


def build_browser_token_response(
    tokens: TokenResponse
) -> BrowserTokenResponse:
    """Expose only the access token to browser JavaScript."""

    return BrowserTokenResponse(
        access_token=tokens.access_token,
        token_type=tokens.token_type,
        expires_in=tokens.expires_in
    )


def parse_refresh_cookie(
    refresh_token: str | None
) -> RefreshRequest:
    """Validate a refresh token received through a cookie."""

    if refresh_token is None:
        raise InvalidRefreshTokenError(
            "Invalid refresh token."
        )

    try:
        return RefreshRequest(
            refresh_token=refresh_token
        )

    except ValidationError:
        raise InvalidRefreshTokenError(
            "Invalid refresh token."
        ) from None


def parse_logout_cookie(
    refresh_token: str | None
) -> LogoutRequest | None:
    """Accept valid logout tokens and ignore malformed cookies."""

    if refresh_token is None:
        return None

    try:
        return LogoutRequest(
            refresh_token=refresh_token
        )

    except ValidationError:
        return None
