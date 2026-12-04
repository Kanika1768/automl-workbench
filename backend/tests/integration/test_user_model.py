import uuid

import pytest

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError

from app.models import User


pytestmark = pytest.mark.integration


def create_test_user(
    db_session,
    email=None
):
    user = User(
        full_name="Test User",
        email=email or f"{uuid.uuid4()}@example.com",
        hashed_password="dummy-test-hash"
    )

    db_session.add(user)
    db_session.commit()
    db_session.refresh(user)

    return user


def test_create_user(db_session):
    user = create_test_user(db_session)

    assert isinstance(user.id, uuid.UUID)
    assert user.full_name == "Test User"
    assert user.hashed_password == "dummy-test-hash"
    assert user.is_active is True
    assert user.created_at is not None
    assert user.updated_at is not None


def test_retrieve_user(db_session):
    user = create_test_user(db_session)

    db_session.expunge_all()

    retrieved_user = db_session.scalar(
        select(User).where(User.id == user.id)
    )

    assert retrieved_user is not None
    assert retrieved_user.id == user.id
    assert retrieved_user.email == user.email


def test_duplicate_email_rejected(db_session):
    first_user = create_test_user(db_session)

    duplicate_user = User(
        full_name="Duplicate User",
        email=first_user.email,
        hashed_password="another-test-hash"
    )

    db_session.add(duplicate_user)

    with pytest.raises(IntegrityError) as error:
        db_session.commit()

    assert error.value.orig.sqlstate == "23505"

    db_session.rollback()


def test_required_email_constraint(db_session):
    user = User(
        full_name="Invalid User",
        hashed_password="dummy-test-hash"
    )

    db_session.add(user)

    with pytest.raises(IntegrityError) as error:
        db_session.commit()

    assert error.value.orig.sqlstate == "23502"

    db_session.rollback()


def test_update_user(db_session):
    user = create_test_user(db_session)

    user.full_name = "Updated User"
    user.is_active = False

    db_session.commit()
    db_session.refresh(user)

    assert user.full_name == "Updated User"
    assert user.is_active is False


def test_delete_user(db_session):
    user = create_test_user(db_session)

    user_id = user.id

    db_session.delete(user)
    db_session.commit()

    assert db_session.get(User, user_id) is None


def test_transaction_rollback(db_session):
    email = f"{uuid.uuid4()}@example.com"

    user = User(
        full_name="Rollback User",
        email=email,
        hashed_password="dummy-test-hash"
    )

    db_session.add(user)
    db_session.flush()

    user_id = user.id

    db_session.rollback()

    assert db_session.get(User, user_id) is None


def test_timezone_aware_timestamps(db_session):
    user = create_test_user(db_session)

    assert user.created_at.utcoffset() is not None
    assert user.updated_at.utcoffset() is not None