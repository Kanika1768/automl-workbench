from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.models import User, RefreshSession
from app.core.security import (
    generate_refresh_token,
    hash_refresh_token
)


pytestmark = pytest.mark.integration


# Helper functions

def create_test_user(db_session):
    user = User(
        full_name="Test User",
        email=f"{uuid4()}@example.com",
        hashed_password="test-password-hash"
    )

    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    return user


def create_test_session(db_session, user_id, **overrides):
    now = datetime.now(timezone.utc)

    values = {
        "user_id": user_id,
        "family_id": uuid4(),
        "token_hash": hash_refresh_token(
            generate_refresh_token()
        ),
        "created_at": now,
        "expires_at": now + timedelta(days=7)
    }

    values.update(overrides)

    refresh_session = RefreshSession(**values)

    db_session.add(refresh_session)
    db_session.commit()
    db_session.refresh(refresh_session)

    return refresh_session


# Session creation and retrieval

def test_create_refresh_session(db_session):
    user = create_test_user(db_session)

    session = create_test_session(
        db_session,
        user.id
    )

    assert session.id is not None
    assert session.user_id == user.id
    assert session.family_id is not None
    assert len(session.token_hash) == 64
    assert session.used_at is None
    assert session.revoked_at is None


def test_retrieve_session_by_token_hash(db_session):
    user = create_test_user(db_session)

    session = create_test_session(
        db_session,
        user.id
    )

    result = db_session.execute(
        select(RefreshSession).where(
            RefreshSession.token_hash == session.token_hash
        )
    ).scalar_one()

    assert result.id == session.id
    assert result.user_id == user.id


# Database constraint tests

def test_duplicate_token_hash_rejected(db_session):
    user = create_test_user(db_session)

    session = create_test_session(
        db_session,
        user.id
    )

    with pytest.raises(IntegrityError) as exc_info:
        create_test_session(
            db_session,
            user.id,
            token_hash=session.token_hash
        )

    db_session.rollback()

    assert exc_info.value.orig.sqlstate == "23505"


def test_nonexistent_user_rejected(db_session):
    with pytest.raises(IntegrityError) as exc_info:
        create_test_session(
            db_session,
            uuid4()
        )

    db_session.rollback()

    assert exc_info.value.orig.sqlstate == "23503"


def test_invalid_expiration_rejected(db_session):
    user = create_test_user(db_session)

    now = datetime.now(timezone.utc)

    with pytest.raises(IntegrityError) as exc_info:
        create_test_session(
            db_session,
            user.id,
            created_at=now,
            expires_at=now - timedelta(days=1)
        )

    db_session.rollback()

    assert exc_info.value.orig.sqlstate == "23514"

    assert (
        exc_info.value.orig.diag.constraint_name
        == "ck_refresh_sessions_valid_expiry"
    )


def test_invalid_hash_length_rejected(db_session):
    user = create_test_user(db_session)

    with pytest.raises(IntegrityError) as exc_info:
        create_test_session(
            db_session,
            user.id,
            token_hash="invalid-hash"
        )

    db_session.rollback()

    assert exc_info.value.orig.sqlstate == "23514"

    assert (
        exc_info.value.orig.diag.constraint_name
        == "ck_refresh_sessions_hash_length"
    )


# Session family tests

def test_multiple_active_tokens_in_family_rejected(
    db_session
):
    user = create_test_user(db_session)

    first_session = create_test_session(
        db_session,
        user.id
    )

    with pytest.raises(IntegrityError) as exc_info:
        create_test_session(
            db_session,
            user.id,
            family_id=first_session.family_id
        )

    db_session.rollback()

    assert exc_info.value.orig.sqlstate == "23505"

    assert (
        exc_info.value.orig.diag.constraint_name
        == "uq_refresh_sessions_active_family"
    )


def test_rotation_after_consumption(db_session):
    user = create_test_user(db_session)

    old_session = create_test_session(
        db_session,
        user.id
    )

    old_session.used_at = datetime.now(timezone.utc)

    db_session.flush()

    new_session = create_test_session(
        db_session,
        user.id,
        family_id=old_session.family_id,
        expires_at=old_session.expires_at
    )

    assert old_session.used_at is not None
    assert new_session.used_at is None
    assert new_session.revoked_at is None

    assert new_session.id != old_session.id
    assert new_session.token_hash != old_session.token_hash
    assert new_session.family_id == old_session.family_id
    assert new_session.expires_at == old_session.expires_at


def test_partial_index_allows_revoked_token_replacement(
    db_session
):
    user = create_test_user(db_session)

    old_session = create_test_session(
        db_session,
        user.id
    )

    old_session.revoked_at = datetime.now(timezone.utc)

    db_session.flush()

    new_session = create_test_session(
        db_session,
        user.id,
        family_id=old_session.family_id,
        expires_at=old_session.expires_at
    )

    assert old_session.revoked_at is not None
    assert new_session.revoked_at is None
    assert new_session.family_id == old_session.family_id


def test_independent_session_families(db_session):
    user = create_test_user(db_session)

    first_session = create_test_session(
        db_session,
        user.id
    )

    second_session = create_test_session(
        db_session,
        user.id
    )

    assert first_session.user_id == second_session.user_id
    assert first_session.family_id != second_session.family_id

    assert first_session.used_at is None
    assert second_session.used_at is None


# Cascade deletion

def test_user_deletion_cascades_sessions(db_session):
    user = create_test_user(db_session)

    user_id = user.id

    create_test_session(db_session, user_id)
    create_test_session(db_session, user_id)

    db_session.delete(user)
    db_session.commit()

    remaining_sessions = db_session.execute(
        select(RefreshSession).where(
            RefreshSession.user_id == user_id
        )
    ).scalars().all()

    assert remaining_sessions == []


# Timestamp verification

def test_timezone_aware_session_timestamps(db_session):
    user = create_test_user(db_session)

    session = create_test_session(
        db_session,
        user.id
    )

    assert session.created_at.utcoffset() is not None
    assert session.expires_at.utcoffset() is not None

    assert session.expires_at > session.created_at


# Transaction rollback

def test_refresh_session_transaction_rollback(db_session):
    user = create_test_user(db_session)

    session_id = uuid4()
    now = datetime.now(timezone.utc)

    session = RefreshSession(
        id=session_id,
        user_id=user.id,
        family_id=uuid4(),
        token_hash=hash_refresh_token(
            generate_refresh_token()
        ),
        created_at=now,
        expires_at=now + timedelta(days=7)
    )

    db_session.add(session)
    db_session.flush()

    db_session.rollback()

    result = db_session.execute(
        select(RefreshSession).where(
            RefreshSession.id == session_id
        )
    ).scalar_one_or_none()

    assert result is None