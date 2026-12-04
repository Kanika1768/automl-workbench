import hashlib
import re
from datetime import datetime, timedelta, timezone

import pytest

from app.config import Settings
from app.core.security import (
    generate_refresh_token,
    hash_refresh_token,
    get_refresh_token_expiry
)


def test_refresh_token_generation():
    token = generate_refresh_token()

    assert isinstance(token, str)
    assert len(token) == 43


def test_refresh_token_url_safe():
    token = generate_refresh_token()

    assert re.fullmatch(r"[A-Za-z0-9_-]{43}", token)


def test_unique_refresh_tokens():
    tokens = {
        generate_refresh_token()
        for _ in range(100)
    }

    assert len(tokens) == 100


def test_refresh_token_hash_length():
    token = generate_refresh_token()
    token_hash = hash_refresh_token(token)

    assert len(token_hash) == 64
    assert re.fullmatch(r"[0-9a-f]{64}", token_hash)


def test_refresh_token_hash_differs_from_original():
    token = generate_refresh_token()

    assert hash_refresh_token(token) != token


def test_refresh_token_hash_is_deterministic():
    token = generate_refresh_token()

    assert hash_refresh_token(token) == hash_refresh_token(token)


def test_different_tokens_produce_different_hashes():
    first_token = generate_refresh_token()
    second_token = generate_refresh_token()

    assert (
        hash_refresh_token(first_token)
        != hash_refresh_token(second_token)
    )


def test_refresh_token_uses_sha256():
    token = "sample-refresh-token"

    expected_hash = hashlib.sha256(
        token.encode("utf-8")
    ).hexdigest()

    assert hash_refresh_token(token) == expected_hash


@pytest.mark.parametrize("expiry_days", [1, 7, 30])
def test_refresh_token_expiration(
    monkeypatch,
    expiry_days
):
    settings = Settings(
        _env_file=None,
        refresh_token_expire_days=expiry_days
    )

    monkeypatch.setattr(
        "app.core.security.get_settings",
        lambda: settings
    )

    before = datetime.now(timezone.utc)
    expires_at = get_refresh_token_expiry()
    after = datetime.now(timezone.utc)

    duration = timedelta(days=expiry_days)

    assert before + duration <= expires_at <= after + duration
    assert expires_at.utcoffset() == timedelta(0)