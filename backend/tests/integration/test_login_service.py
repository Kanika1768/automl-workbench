from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

import pytest
from sqlalchemy import select, func

from app.config import get_settings
from app.models import User, RefreshSession

from app.schemas.auth import (
    RegisterRequest,
    LoginRequest
)

from app.services.auth import (
    register_user,
    login_user,
    InvalidCredentialsError,
    get_dummy_password_hash
)

from app.core.security import (
    decode_access_token,
    hash_refresh_token
)


pytestmark = pytest.mark.integration


# Test fixtures

@pytest.fixture
def registered_user(db_session):
    password = "ExamplePassword123"

    request = RegisterRequest(
        full_name="Test User",
        email=f"{uuid4()}@example.com",
        password=password
    )

    user = register_user(db_session, request)

    return user, password


# Helper functions

def create_login_request(user, password):
    return LoginRequest(
        email=user.email,
        password=password
    )


def find_refresh_session(db_session, token):
    return db_session.execute(
        select(RefreshSession).where(
            RefreshSession.token_hash
            == hash_refresh_token(token)
        )
    ).scalar_one()


def count_refresh_sessions(db_session, user_id):
    return db_session.execute(
        select(func.count())
        .select_from(RefreshSession)
        .where(RefreshSession.user_id == user_id)
    ).scalar_one()


# Successful login tests

def test_successful_login(db_session, registered_user):
    user, password = registered_user

    tokens = login_user(
        db_session,
        create_login_request(user, password)
    )

    assert tokens.access_token
    assert tokens.refresh_token
    assert tokens.token_type == "bearer"


def test_login_email_normalization(
    db_session,
    registered_user
):
    user, password = registered_user

    request = LoginRequest(
        email=user.email.upper(),
        password=password
    )

    tokens = login_user(db_session, request)

    assert decode_access_token(
        tokens.access_token
    ) == user.id


def test_login_access_token_identity(
    db_session,
    registered_user
):
    user, password = registered_user

    tokens = login_user(
        db_session,
        create_login_request(user, password)
    )

    assert decode_access_token(
        tokens.access_token
    ) == user.id


def test_login_access_token_lifetime(
    db_session,
    registered_user
):
    user, password = registered_user

    tokens = login_user(
        db_session,
        create_login_request(user, password)
    )

    assert tokens.expires_in == (
        get_settings().access_token_expire_minutes * 60
    )


# Refresh session tests

def test_login_creates_refresh_session(
    db_session,
    registered_user
):
    user, password = registered_user

    tokens = login_user(
        db_session,
        create_login_request(user, password)
    )

    session = find_refresh_session(
        db_session,
        tokens.refresh_token
    )

    assert session.user_id == user.id
    assert session.family_id is not None
    assert session.used_at is None
    assert session.revoked_at is None


def test_login_stores_only_refresh_token_hash(
    db_session,
    registered_user
):
    user, password = registered_user

    tokens = login_user(
        db_session,
        create_login_request(user, password)
    )

    session = find_refresh_session(
        db_session,
        tokens.refresh_token
    )

    assert session.token_hash == hash_refresh_token(
        tokens.refresh_token
    )

    assert session.token_hash != tokens.refresh_token
    assert len(session.token_hash) == 64


def test_login_refresh_session_expiration(
    db_session,
    registered_user
):
    user, password = registered_user

    lifetime = timedelta(
        days=get_settings().refresh_token_expire_days
    )

    before = datetime.now(timezone.utc)

    tokens = login_user(
        db_session,
        create_login_request(user, password)
    )

    after = datetime.now(timezone.utc)

    session = find_refresh_session(
        db_session,
        tokens.refresh_token
    )

    assert before <= session.created_at <= after

    assert (
        before + lifetime
        <= session.expires_at
        <= after + lifetime
    )

    assert session.expires_at > session.created_at


def test_multiple_logins_create_independent_families(
    db_session,
    registered_user
):
    user, password = registered_user

    request = create_login_request(user, password)

    first_tokens = login_user(db_session, request)
    second_tokens = login_user(db_session, request)

    first_session = find_refresh_session(
        db_session,
        first_tokens.refresh_token
    )

    second_session = find_refresh_session(
        db_session,
        second_tokens.refresh_token
    )

    assert first_session.family_id != second_session.family_id

    assert (
        first_tokens.access_token
        != second_tokens.access_token
    )

    assert (
        first_tokens.refresh_token
        != second_tokens.refresh_token
    )

    assert count_refresh_sessions(
        db_session,
        user.id
    ) == 2


# Invalid login tests

def test_incorrect_password_rejected(
    db_session,
    registered_user
):
    user, _ = registered_user

    request = create_login_request(
        user,
        "IncorrectPassword123"
    )

    with pytest.raises(
        InvalidCredentialsError,
        match="Invalid email or password."
    ):
        login_user(db_session, request)


def test_nonexistent_user_rejected(db_session):
    request = LoginRequest(
        email=f"{uuid4()}@example.com",
        password="ExamplePassword123"
    )

    with pytest.raises(
        InvalidCredentialsError,
        match="Invalid email or password."
    ):
        login_user(db_session, request)


def test_inactive_user_rejected(
    db_session,
    registered_user
):
    user, password = registered_user

    user.is_active = False

    db_session.commit()

    with pytest.raises(
        InvalidCredentialsError,
        match="Invalid email or password."
    ):
        login_user(
            db_session,
            create_login_request(user, password)
        )


def test_failed_login_creates_no_session(
    db_session,
    registered_user
):
    user, _ = registered_user
    user_id = user.id

    with pytest.raises(InvalidCredentialsError):
        login_user(
            db_session,
            create_login_request(
                user,
                "IncorrectPassword123"
            )
        )

    assert count_refresh_sessions(
        db_session,
        user_id
    ) == 0


def test_inactive_login_creates_no_session(
    db_session,
    registered_user
):
    user, password = registered_user
    user_id = user.id

    user.is_active = False

    db_session.commit()

    with pytest.raises(InvalidCredentialsError):
        login_user(
            db_session,
            create_login_request(user, password)
        )

    assert count_refresh_sessions(
        db_session,
        user_id
    ) == 0


# Account enumeration mitigation

def test_nonexistent_user_uses_dummy_hash(db_session):
    request = LoginRequest(
        email=f"{uuid4()}@example.com",
        password="ExamplePassword123"
    )

    dummy_hash = get_dummy_password_hash()

    with patch(
        "app.services.auth.verify_password",
        return_value=False
    ) as mock_verify:

        with pytest.raises(InvalidCredentialsError):
            login_user(db_session, request)

        mock_verify.assert_called_once_with(
            request.password.get_secret_value(),
            dummy_hash
        )


# Transaction recovery tests

def test_session_recovers_after_failed_login(
    db_session,
    registered_user
):
    user, password = registered_user
    user_id = user.id

    with pytest.raises(InvalidCredentialsError):
        login_user(
            db_session,
            create_login_request(
                user,
                "IncorrectPassword123"
            )
        )

    tokens = login_user(
        db_session,
        create_login_request(user, password)
    )

    assert decode_access_token(
        tokens.access_token
    ) == user_id


def test_login_rolls_back_when_token_creation_fails(
    db_session,
    registered_user
):
    user, password = registered_user
    user_id = user.id

    request = create_login_request(user, password)

    with patch(
        "app.services.auth.create_access_token",
        side_effect=RuntimeError("Simulated token failure")
    ):
        with pytest.raises(
            RuntimeError,
            match="Simulated token failure"
        ):
            login_user(db_session, request)

    assert count_refresh_sessions(
        db_session,
        user_id
    ) == 0


def test_login_rolls_back_after_session_insertion(
    db_session,
    registered_user
):
    user, password = registered_user
    user_id = user.id

    request = create_login_request(user, password)

    # Simulate failure after the refresh session
    # has been flushed to PostgreSQL.

    with patch(
        "app.services.auth.TokenResponse",
        side_effect=RuntimeError("Simulated response failure")
    ):
        with pytest.raises(
            RuntimeError,
            match="Simulated response failure"
        ):
            login_user(db_session, request)

    assert count_refresh_sessions(
        db_session,
        user_id
    ) == 0

    # Verify that the session remains usable.

    tokens = login_user(db_session, request)

    assert decode_access_token(
        tokens.access_token
    ) == user_id

    assert count_refresh_sessions(
        db_session,
        user_id
    ) == 1