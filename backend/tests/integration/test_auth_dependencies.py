from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

import jwt
import pytest

from fastapi import HTTPException
from fastapi.security import HTTPAuthorizationCredentials

from sqlalchemy.exc import OperationalError

from app.config import get_settings
from app.models import User

from app.schemas.auth import RegisterRequest
from app.services.auth import register_user

from app.core.security import (
    create_access_token,
    generate_refresh_token
)

from app.dependencies import get_current_user


pytestmark = pytest.mark.integration


# Test fixture

@pytest.fixture
def registered_user(db_session):

    return register_user(
        db_session,
        RegisterRequest(
            full_name="Authentication Test User",
            email=f"{uuid4()}@example.com",
            password="ExamplePassword123"
        )
    )


# Helper functions

def bearer(token, scheme="Bearer"):

    return HTTPAuthorizationCredentials(
        scheme=scheme,
        credentials=token
    )


def assert_unauthorized(db_session, credentials):

    with pytest.raises(HTTPException) as exc_info:

        get_current_user(
            db_session,
            credentials
        )

    exception = exc_info.value

    assert exception.status_code == 401

    assert exception.detail == (
        "Could not validate credentials."
    )

    assert exception.headers == {
        "WWW-Authenticate": "Bearer"
    }


# Successful authentication

def test_valid_access_token(
    db_session,
    registered_user
):

    token = create_access_token(
        registered_user.id
    )

    user = get_current_user(
        db_session,
        bearer(token)
    )

    assert isinstance(user, User)
    assert user.id == registered_user.id
    assert user.email == registered_user.email
    assert user.is_active


def test_case_insensitive_bearer_scheme(
    db_session,
    registered_user
):

    token = create_access_token(
        registered_user.id
    )

    user = get_current_user(
        db_session,
        bearer(token, scheme="bearer")
    )

    assert user.id == registered_user.id


# Invalid credentials

def test_missing_credentials(db_session):

    assert_unauthorized(
        db_session,
        None
    )


def test_unsupported_authentication_scheme(
    db_session,
    registered_user
):

    token = create_access_token(
        registered_user.id
    )

    assert_unauthorized(
        db_session,
        bearer(token, scheme="Basic")
    )


def test_empty_credentials(db_session):

    assert_unauthorized(
        db_session,
        bearer("")
    )


def test_malformed_access_token(db_session):

    assert_unauthorized(
        db_session,
        bearer("invalid-token")
    )


def test_refresh_token_cannot_authenticate(
    db_session
):

    refresh_token = generate_refresh_token()

    assert_unauthorized(
        db_session,
        bearer(refresh_token)
    )


# JWT security

def test_expired_access_token(
    db_session,
    registered_user
):

    settings = get_settings()

    now = datetime.now(timezone.utc)

    payload = {
        "sub": str(registered_user.id),
        "iat": now - timedelta(hours=2),
        "nbf": now - timedelta(hours=2),
        "exp": now - timedelta(hours=1),
        "iss": settings.jwt_issuer,
        "aud": settings.jwt_audience,
        "jti": str(uuid4()),
        "token_type": "access"
    }

    expired_token = jwt.encode(
        payload,
        settings.jwt_signing_key,
        algorithm=settings.jwt_algorithm
    )

    assert_unauthorized(
        db_session,
        bearer(expired_token)
    )


def test_tampered_access_token(
    db_session,
    registered_user
):

    token = create_access_token(
        registered_user.id
    )

    header, payload, signature = token.split(".")

    replacement = (
        "A" if signature[0] != "A" else "B"
    )

    tampered_signature = (
        replacement + signature[1:]
    )

    tampered_token = (
        f"{header}.{payload}.{tampered_signature}"
    )

    assert_unauthorized(
        db_session,
        bearer(tampered_token)
    )


# Account state verification

def test_nonexistent_user_rejected(db_session):

    token = create_access_token(
        uuid4()
    )

    assert_unauthorized(
        db_session,
        bearer(token)
    )


def test_inactive_user_rejected(
    db_session,
    registered_user
):

    token = create_access_token(
        registered_user.id
    )

    registered_user.is_active = False

    db_session.commit()

    assert_unauthorized(
        db_session,
        bearer(token)
    )


def test_reactivated_user_can_authenticate(
    db_session,
    registered_user
):

    token = create_access_token(
        registered_user.id
    )

    registered_user.is_active = False

    db_session.commit()

    assert_unauthorized(
        db_session,
        bearer(token)
    )

    registered_user.is_active = True

    db_session.commit()

    user = get_current_user(
        db_session,
        bearer(token)
    )

    assert user.id == registered_user.id
    assert user.is_active


def test_deleted_user_rejected(
    db_session,
    registered_user
):

    token = create_access_token(
        registered_user.id
    )

    db_session.delete(registered_user)

    db_session.commit()

    assert_unauthorized(
        db_session,
        bearer(token)
    )


# User identity isolation

def test_token_identifies_correct_user(
    db_session,
    registered_user
):

    second_user = register_user(
        db_session,
        RegisterRequest(
            full_name="Second Authentication User",
            email=f"{uuid4()}@example.com",
            password="AnotherPassword123"
        )
    )

    first_token = create_access_token(
        registered_user.id
    )

    second_token = create_access_token(
        second_user.id
    )

    first_authenticated = get_current_user(
        db_session,
        bearer(first_token)
    )

    second_authenticated = get_current_user(
        db_session,
        bearer(second_token)
    )

    assert first_authenticated.id == (
        registered_user.id
    )

    assert second_authenticated.id == (
        second_user.id
    )

    assert first_authenticated.id != (
        second_authenticated.id
    )


# Database and configuration failures

def test_database_failure_is_not_hidden(
    db_session,
    registered_user
):

    token = create_access_token(
        registered_user.id
    )

    with patch.object(
        db_session,
        "execute",
        side_effect=OperationalError(
            None,
            None,
            Exception("Simulated database failure")
        )
    ):

        with pytest.raises(OperationalError):

            get_current_user(
                db_session,
                bearer(token)
            )


def test_signing_configuration_failure_is_not_hidden(
    db_session,
    registered_user
):

    token = create_access_token(
        registered_user.id
    )

    with patch(
        "app.dependencies.decode_access_token",
        side_effect=ValueError(
            "Missing JWT signing configuration"
        )
    ):

        with pytest.raises(
            ValueError,
            match="Missing JWT signing configuration"
        ):

            get_current_user(
                db_session,
                bearer(token)
            )


def test_invalid_token_does_not_query_database(
    db_session
):

    with patch.object(
        db_session,
        "execute"
    ) as mock_execute:

        assert_unauthorized(
            db_session,
            bearer("invalid-token")
        )

        mock_execute.assert_not_called()