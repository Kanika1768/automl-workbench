from uuid import uuid4
from unittest.mock import patch

import pytest
from sqlalchemy import select, func

from app.models import User
from app.schemas.auth import RegisterRequest, UserResponse
from app.core.security import verify_password
from app.services.auth import (
    register_user,
    EmailAlreadyRegisteredError
)


pytestmark = pytest.mark.integration


# Helper functions

def create_registration_request(**overrides):
    values = {
        "full_name": "Test User",
        "email": f"{uuid4()}@example.com",
        "password": "ExamplePassword123"
    }

    values.update(overrides)

    return RegisterRequest(**values)


# Successful registration

def test_successful_registration(db_session):
    request = create_registration_request()

    user = register_user(db_session, request)

    assert user.id is not None
    assert user.full_name == request.full_name
    assert user.email == request.email
    assert user.is_active is True

    stored_user = db_session.execute(
        select(User).where(User.id == user.id)
    ).scalar_one()

    assert stored_user.email == request.email


# Password security

def test_registration_stores_hashed_password(db_session):
    request = create_registration_request()

    user = register_user(db_session, request)

    assert user.hashed_password != (
        request.password.get_secret_value()
    )

    assert user.hashed_password.startswith("$argon2id$")
    assert len(user.hashed_password) <= 255


def test_registered_password_verification(db_session):
    request = create_registration_request()

    user = register_user(db_session, request)

    assert verify_password(
        request.password.get_secret_value(),
        user.hashed_password
    )


def test_incorrect_registered_password_rejected(db_session):
    request = create_registration_request()

    user = register_user(db_session, request)

    assert not verify_password(
        "IncorrectPassword123",
        user.hashed_password
    )


# Input normalization

def test_registration_normalizes_user_details(db_session):
    email = f"{uuid4()}@example.com"

    request = create_registration_request(
        full_name="   Test User   ",
        email=email.upper()
    )

    user = register_user(db_session, request)

    assert user.full_name == "Test User"
    assert user.email == email


# Duplicate email handling

def test_duplicate_registration_rejected(db_session):
    request = create_registration_request()

    register_user(db_session, request)

    with pytest.raises(EmailAlreadyRegisteredError):
        register_user(db_session, request)

    count = db_session.execute(
        select(func.count())
        .select_from(User)
        .where(User.email == request.email)
    ).scalar_one()

    assert count == 1


def test_case_insensitive_duplicate_email(db_session):
    email = f"{uuid4()}@example.com"

    first_request = create_registration_request(
        email=email
    )

    second_request = create_registration_request(
        email=email.upper()
    )

    register_user(db_session, first_request)

    with pytest.raises(EmailAlreadyRegisteredError):
        register_user(db_session, second_request)


# Database-level duplicate handling

def test_database_duplicate_violation_handled(db_session):
    request = create_registration_request()

    register_user(db_session, request)

    # Simulate the initial email lookup returning no user.
    # PostgreSQL must still reject the duplicate insertion.

    with patch.object(db_session, "execute") as mock_execute:
        mock_execute.return_value.scalar_one_or_none.return_value = None

        with pytest.raises(EmailAlreadyRegisteredError):
            register_user(db_session, request)

    count = db_session.execute(
        select(func.count())
        .select_from(User)
        .where(User.email == request.email)
    ).scalar_one()

    assert count == 1


def test_session_recovers_after_duplicate_violation(db_session):
    request = create_registration_request()

    register_user(db_session, request)

    with patch.object(db_session, "execute") as mock_execute:
        mock_execute.return_value.scalar_one_or_none.return_value = None

        with pytest.raises(EmailAlreadyRegisteredError):
            register_user(db_session, request)

    new_request = create_registration_request()

    new_user = register_user(db_session, new_request)

    assert new_user.id is not None
    assert new_user.email == new_request.email


# Independent registrations

def test_independent_user_registrations(db_session):
    first_request = create_registration_request()
    second_request = create_registration_request()

    first_user = register_user(
        db_session,
        first_request
    )

    second_user = register_user(
        db_session,
        second_request
    )

    assert first_user.id != second_user.id
    assert first_user.email != second_user.email

    # Both users have the same plaintext password,
    # but random salts should produce different hashes.

    assert (
        first_user.hashed_password
        != second_user.hashed_password
    )


# Public response security

def test_registration_response_excludes_password(db_session):
    request = create_registration_request()

    user = register_user(db_session, request)

    response = UserResponse.model_validate(user)

    data = response.model_dump()

    assert "password" not in data
    assert "hashed_password" not in data

    assert (
        user.hashed_password
        not in response.model_dump_json()
    )

    assert (
        request.password.get_secret_value()
        not in response.model_dump_json()
    )


# Timestamp verification

def test_registration_timestamps(db_session):
    request = create_registration_request()

    user = register_user(db_session, request)

    assert user.created_at is not None
    assert user.updated_at is not None

    assert user.created_at.utcoffset() is not None
    assert user.updated_at.utcoffset() is not None

    assert user.updated_at >= user.created_at