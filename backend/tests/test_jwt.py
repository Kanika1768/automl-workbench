from datetime import datetime, timedelta, timezone
from uuid import UUID, uuid4

import jwt
import pytest

from app.config import Settings
from app.core.security import (
    create_access_token,
    decode_access_token,
    InvalidAccessTokenError
)


@pytest.fixture
def jwt_settings(monkeypatch):
    settings = Settings(
        _env_file=None,
        jwt_secret_key="test-signing-key-" * 4,
        jwt_algorithm="HS256",
        jwt_issuer="automl-workbench-test",
        jwt_audience="automl-workbench-test-api",
        access_token_expire_minutes=30,
        refresh_token_expire_days=7
    )

    monkeypatch.setattr(
        "app.core.security.get_settings",
        lambda: settings
    )

    return settings


@pytest.fixture
def user_id():
    return uuid4()


@pytest.fixture
def valid_payload(jwt_settings, user_id):
    now = datetime.now(timezone.utc)

    return {
        "sub": str(user_id),
        "iat": now,
        "nbf": now,
        "exp": now + timedelta(minutes=30),
        "iss": jwt_settings.jwt_issuer,
        "aud": jwt_settings.jwt_audience,
        "jti": str(uuid4()),
        "token_type": "access"
    }


def sign_token(payload, settings):
    return jwt.encode(
        payload,
        settings.jwt_signing_key,
        algorithm=settings.jwt_algorithm
    )


# Valid token tests

def test_access_token_generation(jwt_settings, user_id):
    token = create_access_token(user_id)

    assert isinstance(token, str)
    assert len(token.split(".")) == 3


def test_valid_access_token(jwt_settings, user_id):
    token = create_access_token(user_id)

    decoded_user_id = decode_access_token(token)

    assert isinstance(decoded_user_id, UUID)
    assert decoded_user_id == user_id


def test_unique_access_tokens(jwt_settings, user_id):
    first_token = create_access_token(user_id)
    second_token = create_access_token(user_id)

    assert first_token != second_token


def test_access_token_claims(jwt_settings, user_id):
    token = create_access_token(user_id)

    payload = jwt.decode(
        token,
        jwt_settings.jwt_signing_key,
        algorithms=["HS256"],
        issuer=jwt_settings.jwt_issuer,
        audience=jwt_settings.jwt_audience
    )

    assert payload["sub"] == str(user_id)
    assert payload["iss"] == jwt_settings.jwt_issuer
    assert payload["aud"] == jwt_settings.jwt_audience
    assert payload["token_type"] == "access"

    assert payload["exp"] - payload["iat"] == 1800
    assert payload["nbf"] == payload["iat"]

    assert isinstance(UUID(payload["jti"]), UUID)


# Invalid token tests

def test_expired_access_token(
    jwt_settings,
    valid_payload
):
    now = datetime.now(timezone.utc)

    valid_payload["iat"] = now - timedelta(hours=1)
    valid_payload["nbf"] = now - timedelta(hours=1)
    valid_payload["exp"] = now - timedelta(minutes=30)

    token = sign_token(valid_payload, jwt_settings)

    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(token)


def test_incorrect_signing_key(valid_payload):
    token = jwt.encode(
        valid_payload,
        "different-signing-key-" * 4,
        algorithm="HS256"
    )

    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(token)


def test_tampered_signature(jwt_settings, user_id):
    token = create_access_token(user_id)

    header, payload, signature = token.split(".")

    replacement = "A" if signature[0] != "A" else "B"

    tampered_token = (
        f"{header}.{payload}."
        f"{replacement}{signature[1:]}"
    )

    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(tampered_token)


@pytest.mark.parametrize(
    "token",
    ["", "invalid-token", "abc.def.ghi"]
)
def test_malformed_token(jwt_settings, token):
    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(token)


@pytest.mark.parametrize(
    "claim",
    [
        "sub",
        "iat",
        "nbf",
        "exp",
        "iss",
        "aud",
        "jti",
        "token_type"
    ]
)
def test_missing_required_claim(
    jwt_settings,
    valid_payload,
    claim
):
    valid_payload.pop(claim)

    token = sign_token(valid_payload, jwt_settings)

    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(token)


@pytest.mark.parametrize(
    "claim, invalid_value",
    [
        ("iss", "unknown-issuer"),
        ("aud", "unknown-audience"),
        ("sub", "invalid-user-uuid"),
        ("jti", "invalid-token-uuid"),
        ("token_type", "refresh")
    ]
)
def test_invalid_claim_value(
    jwt_settings,
    valid_payload,
    claim,
    invalid_value
):
    valid_payload[claim] = invalid_value

    token = sign_token(valid_payload, jwt_settings)

    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(token)


def test_future_not_before(
    jwt_settings,
    valid_payload
):
    valid_payload["nbf"] = (
        datetime.now(timezone.utc)
        + timedelta(minutes=10)
    )

    token = sign_token(valid_payload, jwt_settings)

    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(token)


def test_future_issued_at(
    jwt_settings,
    valid_payload
):
    valid_payload["iat"] = (
        datetime.now(timezone.utc)
        + timedelta(minutes=10)
    )

    token = sign_token(valid_payload, jwt_settings)

    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(token)


def test_unsupported_signing_algorithm(
    jwt_settings,
    valid_payload
):
    token = jwt.encode(
        valid_payload,
        jwt_settings.jwt_signing_key,
        algorithm="HS512"
    )

    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(token)


def test_unsigned_token(
    jwt_settings,
    valid_payload
):
    token = jwt.encode(
        valid_payload,
        key="",
        algorithm="none"
    )

    with pytest.raises(InvalidAccessTokenError):
        decode_access_token(token)

def test_jwt_numeric_overflow_is_rejected(monkeypatch):

    import pytest
    import jwt

    from app.core.security import (
        decode_access_token,
        InvalidAccessTokenError
    )

    def raise_numeric_overflow(*args, **kwargs):

        raise OverflowError(
            "Invalid numeric timestamp"
        )

    monkeypatch.setattr(
        jwt,
        "decode",
        raise_numeric_overflow
    )

    with pytest.raises(
        InvalidAccessTokenError,
        match="Invalid access token."
    ):

        decode_access_token("dummy-token")