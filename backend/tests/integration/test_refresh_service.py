from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

import pytest
from sqlalchemy import select

from app.config import get_settings
from app.models import User, RefreshSession

from app.schemas.auth import (
    RegisterRequest,
    LoginRequest,
    RefreshRequest
)

from app.services.auth import (
    register_user,
    login_user,
    refresh_user_tokens,
    InvalidRefreshTokenError
)

from app.core.security import (
    decode_access_token,
    generate_refresh_token,
    hash_refresh_token
)


pytestmark = pytest.mark.integration


# Test fixtures

@pytest.fixture
def authenticated_user(db_session):
    password = "ExamplePassword123"

    user = register_user(
        db_session,
        RegisterRequest(
            full_name="Test User",
            email=f"{uuid4()}@example.com",
            password=password
        )
    )

    login_request = LoginRequest(
        email=user.email,
        password=password
    )

    tokens = login_user(
        db_session,
        login_request
    )

    return user.id, login_request, tokens


# Helper functions

def find_session(db_session, token):
    return db_session.execute(
        select(RefreshSession)
        .where(
            RefreshSession.token_hash
            == hash_refresh_token(token)
        )
        .execution_options(populate_existing=True)
    ).scalar_one()


def rotate(db_session, token):
    return refresh_user_tokens(
        db_session,
        RefreshRequest(refresh_token=token)
    )


def get_family_sessions(db_session, family_id):
    return db_session.execute(
        select(RefreshSession)
        .where(
            RefreshSession.family_id == family_id
        )
        .execution_options(populate_existing=True)
    ).scalars().all()


# Successful rotation tests

def test_successful_refresh(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    new_tokens = rotate(
        db_session,
        tokens.refresh_token
    )

    assert new_tokens.access_token != tokens.access_token
    assert new_tokens.refresh_token != tokens.refresh_token
    assert new_tokens.token_type == "bearer"


def test_refreshed_access_token_identity(
    db_session,
    authenticated_user
):
    user_id, _, tokens = authenticated_user

    new_tokens = rotate(
        db_session,
        tokens.refresh_token
    )

    assert decode_access_token(
        new_tokens.access_token
    ) == user_id


def test_refreshed_access_token_lifetime(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    new_tokens = rotate(
        db_session,
        tokens.refresh_token
    )

    assert new_tokens.expires_in == (
        get_settings().access_token_expire_minutes * 60
    )


def test_old_refresh_token_consumed(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    rotate(db_session, tokens.refresh_token)

    old_session = find_session(
        db_session,
        tokens.refresh_token
    )

    assert old_session.used_at is not None
    assert old_session.revoked_at is None


def test_replacement_refresh_session(
    db_session,
    authenticated_user
):
    user_id, _, tokens = authenticated_user

    new_tokens = rotate(
        db_session,
        tokens.refresh_token
    )

    session = find_session(
        db_session,
        new_tokens.refresh_token
    )

    assert session.user_id == user_id
    assert session.used_at is None
    assert session.revoked_at is None

    assert session.token_hash == hash_refresh_token(
        new_tokens.refresh_token
    )

    assert session.token_hash != new_tokens.refresh_token


def test_session_family_preserved(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    original = find_session(
        db_session,
        tokens.refresh_token
    )

    family_id = original.family_id

    new_tokens = rotate(
        db_session,
        tokens.refresh_token
    )

    replacement = find_session(
        db_session,
        new_tokens.refresh_token
    )

    assert replacement.family_id == family_id


def test_fixed_expiration_preserved(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    original = find_session(
        db_session,
        tokens.refresh_token
    )

    original_expiry = original.expires_at

    new_tokens = rotate(
        db_session,
        tokens.refresh_token
    )

    replacement = find_session(
        db_session,
        new_tokens.refresh_token
    )

    assert replacement.expires_at == original_expiry


def test_multiple_refresh_rotations(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    original = find_session(
        db_session,
        tokens.refresh_token
    )

    family_id = original.family_id
    expiry = original.expires_at

    current_tokens = tokens

    for _ in range(3):
        current_tokens = rotate(
            db_session,
            current_tokens.refresh_token
        )

    sessions = get_family_sessions(
        db_session,
        family_id
    )

    assert len(sessions) == 4

    assert all(
        session.expires_at == expiry
        for session in sessions
    )

    active_sessions = [
        session
        for session in sessions
        if session.used_at is None
        and session.revoked_at is None
    ]

    assert len(active_sessions) == 1

    assert active_sessions[0].token_hash == (
        hash_refresh_token(
            current_tokens.refresh_token
        )
    )


# Invalid refresh token tests

def test_unknown_refresh_token_rejected(db_session):
    with pytest.raises(
        InvalidRefreshTokenError,
        match="Invalid refresh token."
    ):
        rotate(
            db_session,
            generate_refresh_token()
        )


def test_expired_refresh_token_rejected(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    now = datetime.now(timezone.utc)

    # Simulate a session created eight days ago
    # that expired yesterday.

    session.created_at = now - timedelta(days=8)
    session.expires_at = now - timedelta(days=1)

    db_session.commit()

    with pytest.raises(InvalidRefreshTokenError):
        rotate(db_session, tokens.refresh_token)

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    assert session.used_at is None


def test_revoked_refresh_token_rejected(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    session.revoked_at = datetime.now(timezone.utc)

    db_session.commit()

    with pytest.raises(InvalidRefreshTokenError):
        rotate(db_session, tokens.refresh_token)


def test_inactive_user_refresh_rejected(
    db_session,
    authenticated_user
):
    user_id, _, tokens = authenticated_user

    user = db_session.get(User, user_id)

    user.is_active = False

    db_session.commit()

    with pytest.raises(InvalidRefreshTokenError):
        rotate(db_session, tokens.refresh_token)

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    assert session.used_at is None


# Token reuse detection

def test_consumed_token_reuse_rejected(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    rotate(db_session, tokens.refresh_token)

    with pytest.raises(InvalidRefreshTokenError):
        rotate(db_session, tokens.refresh_token)


def test_reuse_revokes_entire_family(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    original = find_session(
        db_session,
        tokens.refresh_token
    )

    family_id = original.family_id

    second_tokens = rotate(
        db_session,
        tokens.refresh_token
    )

    rotate(
        db_session,
        second_tokens.refresh_token
    )

    with pytest.raises(InvalidRefreshTokenError):
        rotate(db_session, tokens.refresh_token)

    sessions = get_family_sessions(
        db_session,
        family_id
    )

    assert len(sessions) == 3

    assert all(
        session.revoked_at is not None
        for session in sessions
    )


def test_latest_token_rejected_after_reuse(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    latest_tokens = rotate(
        db_session,
        tokens.refresh_token
    )

    with pytest.raises(InvalidRefreshTokenError):
        rotate(db_session, tokens.refresh_token)

    with pytest.raises(InvalidRefreshTokenError):
        rotate(
            db_session,
            latest_tokens.refresh_token
        )


def test_reuse_does_not_revoke_other_families(
    db_session,
    authenticated_user
):
    user_id, login_request, tokens = authenticated_user

    independent_tokens = login_user(
        db_session,
        login_request
    )

    rotate(db_session, tokens.refresh_token)

    with pytest.raises(InvalidRefreshTokenError):
        rotate(db_session, tokens.refresh_token)

    independent_session = find_session(
        db_session,
        independent_tokens.refresh_token
    )

    assert independent_session.revoked_at is None

    new_tokens = rotate(
        db_session,
        independent_tokens.refresh_token
    )

    assert decode_access_token(
        new_tokens.access_token
    ) == user_id


# Transaction failure and recovery tests

def test_rotation_rolls_back_on_token_failure(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    with patch(
        "app.services.auth.create_access_token",
        side_effect=RuntimeError(
            "Simulated token failure"
        )
    ):
        with pytest.raises(RuntimeError):
            rotate(db_session, tokens.refresh_token)

    original = find_session(
        db_session,
        tokens.refresh_token
    )

    assert original.used_at is None
    assert original.revoked_at is None


def test_rotation_rolls_back_after_insertion(
    db_session,
    authenticated_user
):
    _, _, tokens = authenticated_user

    original = find_session(
        db_session,
        tokens.refresh_token
    )

    family_id = original.family_id

    # Fail after the replacement has been inserted
    # but before the transaction commits.

    with patch(
        "app.services.auth.TokenResponse",
        side_effect=RuntimeError(
            "Simulated response failure"
        )
    ):
        with pytest.raises(RuntimeError):
            rotate(db_session, tokens.refresh_token)

    original = find_session(
        db_session,
        tokens.refresh_token
    )

    assert original.used_at is None
    assert original.revoked_at is None

    sessions = get_family_sessions(
        db_session,
        family_id
    )

    assert len(sessions) == 1

    # Original token must still be usable.

    new_tokens = rotate(
        db_session,
        tokens.refresh_token
    )

    assert new_tokens.refresh_token != tokens.refresh_token


def test_session_recovers_after_invalid_refresh(
    db_session,
    authenticated_user
):
    user_id, _, tokens = authenticated_user

    with pytest.raises(InvalidRefreshTokenError):
        rotate(
            db_session,
            generate_refresh_token()
        )

    new_tokens = rotate(
        db_session,
        tokens.refresh_token
    )

    assert decode_access_token(
        new_tokens.access_token
    ) == user_id