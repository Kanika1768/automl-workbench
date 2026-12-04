from datetime import datetime, timedelta, timezone
from unittest.mock import patch
from uuid import uuid4

import pytest
from sqlalchemy import select, func

from app.models import User, RefreshSession

from app.schemas.auth import (
    RegisterRequest,
    LoginRequest,
    RefreshRequest,
    LogoutRequest
)

from app.services.auth import (
    register_user,
    login_user,
    refresh_user_tokens,
    logout_user,
    InvalidRefreshTokenError
)

from app.core.security import (
    generate_refresh_token,
    hash_refresh_token,
    decode_access_token
)


pytestmark = pytest.mark.integration


# Test fixture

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


def find_family(db_session, family_id):

    return db_session.execute(
        select(RefreshSession)
        .where(
            RefreshSession.family_id == family_id
        )
        .execution_options(populate_existing=True)
    ).scalars().all()


def logout(db_session, token):

    return logout_user(
        db_session,
        LogoutRequest(refresh_token=token)
    )


def rotate(db_session, token):

    return refresh_user_tokens(
        db_session,
        RefreshRequest(refresh_token=token)
    )


# Successful logout tests

def test_successful_logout(
    db_session,
    authenticated_user
):

    _, _, tokens = authenticated_user

    result = logout(
        db_session,
        tokens.refresh_token
    )

    assert result is None

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    assert session.revoked_at is not None


def test_logout_revokes_entire_family(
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

    third_tokens = rotate(
        db_session,
        second_tokens.refresh_token
    )

    logout(
        db_session,
        third_tokens.refresh_token
    )

    sessions = find_family(
        db_session,
        family_id
    )

    assert len(sessions) == 3

    assert all(
        session.revoked_at is not None
        for session in sessions
    )


def test_logged_out_token_cannot_refresh(
    db_session,
    authenticated_user
):

    _, _, tokens = authenticated_user

    logout(
        db_session,
        tokens.refresh_token
    )

    with pytest.raises(InvalidRefreshTokenError):

        rotate(
            db_session,
            tokens.refresh_token
        )


def test_logout_using_consumed_token(
    db_session,
    authenticated_user
):

    _, _, tokens = authenticated_user

    replacement = rotate(
        db_session,
        tokens.refresh_token
    )

    logout(
        db_session,
        tokens.refresh_token
    )

    session = find_session(
        db_session,
        replacement.refresh_token
    )

    assert session.revoked_at is not None

    with pytest.raises(InvalidRefreshTokenError):

        rotate(
            db_session,
            replacement.refresh_token
        )


# Idempotency and edge cases

def test_repeated_logout_is_idempotent(
    db_session,
    authenticated_user
):

    _, _, tokens = authenticated_user

    logout(
        db_session,
        tokens.refresh_token
    )

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    original_revocation = session.revoked_at

    logout(
        db_session,
        tokens.refresh_token
    )

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    assert session.revoked_at == original_revocation


def test_unknown_token_logout_succeeds(
    db_session,
    authenticated_user
):

    user_id, _, tokens = authenticated_user

    def count_sessions():

        return db_session.execute(
            select(func.count())
            .select_from(RefreshSession)
            .where(
                RefreshSession.user_id == user_id
            )
        ).scalar_one()

    before = count_sessions()

    result = logout(
        db_session,
        generate_refresh_token()
    )

    assert result is None

    assert count_sessions() == before

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    assert session.revoked_at is None


def test_expired_token_logout(
    db_session,
    authenticated_user
):

    _, _, tokens = authenticated_user

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    now = datetime.now(timezone.utc)

    session.created_at = now - timedelta(days=8)
    session.expires_at = now - timedelta(days=1)

    db_session.commit()

    logout(
        db_session,
        tokens.refresh_token
    )

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    assert session.revoked_at is not None


def test_inactive_user_can_logout(
    db_session,
    authenticated_user
):

    user_id, _, tokens = authenticated_user

    user = db_session.get(User, user_id)

    user.is_active = False

    db_session.commit()

    logout(
        db_session,
        tokens.refresh_token
    )

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    assert session.revoked_at is not None


# Session isolation

def test_logout_preserves_other_login_families(
    db_session,
    authenticated_user
):

    user_id, login_request, tokens = authenticated_user

    independent_tokens = login_user(
        db_session,
        login_request
    )

    logout(
        db_session,
        tokens.refresh_token
    )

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


def test_logout_preserves_other_users_sessions(
    db_session,
    authenticated_user
):

    _, _, first_tokens = authenticated_user

    password = "AnotherPassword123"

    second_user = register_user(
        db_session,
        RegisterRequest(
            full_name="Second Test User",
            email=f"{uuid4()}@example.com",
            password=password
        )
    )

    second_tokens = login_user(
        db_session,
        LoginRequest(
            email=second_user.email,
            password=password
        )
    )

    logout(
        db_session,
        first_tokens.refresh_token
    )

    second_session = find_session(
        db_session,
        second_tokens.refresh_token
    )

    assert second_session.revoked_at is None

    new_tokens = rotate(
        db_session,
        second_tokens.refresh_token
    )

    assert decode_access_token(
        new_tokens.access_token
    ) == second_user.id


# Stateless access token behaviour

def test_logout_does_not_immediately_invalidate_jwt(
    db_session,
    authenticated_user
):

    user_id, _, tokens = authenticated_user

    logout(
        db_session,
        tokens.refresh_token
    )

    assert decode_access_token(
        tokens.access_token
    ) == user_id


# Transaction failure and recovery

def test_logout_rolls_back_after_revocation(
    db_session,
    authenticated_user
):

    _, _, tokens = authenticated_user

    with patch.object(
        db_session,
        "commit",
        side_effect=RuntimeError(
            "Simulated commit failure"
        )
    ):

        with pytest.raises(
            RuntimeError,
            match="Simulated commit failure"
        ):

            logout(
                db_session,
                tokens.refresh_token
            )

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    assert session.revoked_at is None

    # Verify that the session remains usable.

    logout(
        db_session,
        tokens.refresh_token
    )

    session = find_session(
        db_session,
        tokens.refresh_token
    )

    assert session.revoked_at is not None