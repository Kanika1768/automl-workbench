from datetime import datetime, timezone
from uuid import uuid4

import pytest
from pydantic import ValidationError

from app.models import User
from app.core.security import generate_refresh_token
from app.schemas.auth import (
    RegisterRequest,
    LoginRequest,
    RefreshRequest,
    LogoutRequest,
    UserResponse,
    TokenResponse
)


@pytest.fixture
def registration_data():
    return {
        "full_name": "Test User",
        "email": "student@example.com",
        "password": "ExamplePassword123"
    }


# Registration schema tests

def test_valid_registration(registration_data):
    request = RegisterRequest(**registration_data)

    assert request.full_name == "Test User"
    assert request.email == "student@example.com"
    assert (
        request.password.get_secret_value()
        == "ExamplePassword123"
    )


def test_full_name_normalization(registration_data):
    registration_data["full_name"] = "   Test User   "

    request = RegisterRequest(**registration_data)

    assert request.full_name == "Test User"


def test_registration_email_normalization(registration_data):
    registration_data["email"] = "STUDENT@EXAMPLE.COM"

    request = RegisterRequest(**registration_data)

    assert request.email == "student@example.com"


@pytest.mark.parametrize(
    "full_name",
    ["", " ", "A", "A" * 101]
)
def test_invalid_full_name(registration_data, full_name):
    registration_data["full_name"] = full_name

    with pytest.raises(ValidationError):
        RegisterRequest(**registration_data)


@pytest.mark.parametrize(
    "email",
    ["invalid-email", "student@", "@example.com", ""]
)
def test_invalid_registration_email(registration_data, email):
    registration_data["email"] = email

    with pytest.raises(ValidationError):
        RegisterRequest(**registration_data)


@pytest.mark.parametrize("length", [15, 128])
def test_valid_password_boundaries(registration_data, length):
    registration_data["password"] = "a" * length

    request = RegisterRequest(**registration_data)

    assert len(request.password.get_secret_value()) == length


@pytest.mark.parametrize("length", [0, 14, 129])
def test_invalid_password_boundaries(registration_data, length):
    registration_data["password"] = "a" * length

    with pytest.raises(ValidationError):
        RegisterRequest(**registration_data)


def test_password_whitespace_preserved(registration_data):
    password = "  ExamplePassword123  "

    registration_data["password"] = password

    request = RegisterRequest(**registration_data)

    assert request.password.get_secret_value() == password


def test_registration_password_masked(registration_data):
    request = RegisterRequest(**registration_data)

    assert str(request.password) == "**********"

    assert (
        registration_data["password"]
        not in request.model_dump_json()
    )

    assert registration_data["password"] not in repr(request)


@pytest.mark.parametrize(
    "field",
    ["full_name", "email", "password"]
)
def test_missing_registration_field(registration_data, field):
    registration_data.pop(field)

    with pytest.raises(ValidationError):
        RegisterRequest(**registration_data)


def test_registration_extra_field_rejected(registration_data):
    registration_data["is_admin"] = True

    with pytest.raises(ValidationError):
        RegisterRequest(**registration_data)


# Login schema tests

def test_valid_login():
    request = LoginRequest(
        email="student@example.com",
        password="ExamplePassword123"
    )

    assert request.email == "student@example.com"

    assert (
        request.password.get_secret_value()
        == "ExamplePassword123"
    )


def test_login_email_normalization():
    request = LoginRequest(
        email="STUDENT@EXAMPLE.COM",
        password="ExamplePassword123"
    )

    assert request.email == "student@example.com"


def test_login_invalid_email():
    with pytest.raises(ValidationError):
        LoginRequest(
            email="invalid-email",
            password="ExamplePassword123"
        )


@pytest.mark.parametrize("length", [0, 129])
def test_login_invalid_password_length(length):
    with pytest.raises(ValidationError):
        LoginRequest(
            email="student@example.com",
            password="a" * length
        )


def test_login_accepts_short_password():
    request = LoginRequest(
        email="student@example.com",
        password="abc"
    )

    assert request.password.get_secret_value() == "abc"


def test_login_extra_field_rejected():
    with pytest.raises(ValidationError):
        LoginRequest(
            email="student@example.com",
            password="ExamplePassword123",
            is_active=True
        )


# Refresh and logout schema tests

@pytest.mark.parametrize(
    "schema",
    [RefreshRequest, LogoutRequest]
)
def test_valid_refresh_token_request(schema):
    token = generate_refresh_token()

    request = schema(refresh_token=token)

    assert request.refresh_token == token


@pytest.mark.parametrize(
    "schema",
    [RefreshRequest, LogoutRequest]
)
@pytest.mark.parametrize(
    "token",
    [
        "",
        "a" * 42,
        "a" * 44,
        "!" * 43,
        " " * 43
    ]
)
def test_invalid_refresh_token_request(schema, token):
    with pytest.raises(ValidationError):
        schema(refresh_token=token)


@pytest.mark.parametrize(
    "schema",
    [RefreshRequest, LogoutRequest]
)
def test_missing_refresh_token(schema):
    with pytest.raises(ValidationError):
        schema()


@pytest.mark.parametrize(
    "schema",
    [RefreshRequest, LogoutRequest]
)
def test_refresh_request_extra_field_rejected(schema):
    with pytest.raises(ValidationError):
        schema(
            refresh_token=generate_refresh_token(),
            user_id=str(uuid4())
        )


# Public user response tests

def test_user_response_from_sqlalchemy_model():
    now = datetime.now(timezone.utc)

    user = User(
        id=uuid4(),
        full_name="Test User",
        email="student@example.com",
        hashed_password="example-password-hash",
        is_active=True,
        created_at=now,
        updated_at=now
    )

    response = UserResponse.model_validate(user)

    assert response.id == user.id
    assert response.full_name == user.full_name
    assert response.email == user.email
    assert response.is_active is True
    assert response.created_at == now
    assert response.updated_at == now


def test_user_response_excludes_sensitive_fields():
    now = datetime.now(timezone.utc)

    user = User(
        id=uuid4(),
        full_name="Test User",
        email="student@example.com",
        hashed_password="example-password-hash",
        is_active=True,
        created_at=now,
        updated_at=now
    )

    response = UserResponse.model_validate(user)

    data = response.model_dump()

    assert "password" not in data
    assert "hashed_password" not in data

    assert (
        user.hashed_password
        not in response.model_dump_json()
    )


# Token response tests

def test_valid_token_response():
    token = generate_refresh_token()

    response = TokenResponse(
        access_token="example-access-token",
        refresh_token=token,
        expires_in=1800
    )

    assert response.access_token == "example-access-token"
    assert response.refresh_token == token
    assert response.token_type == "bearer"
    assert response.expires_in == 1800


@pytest.mark.parametrize("expires_in", [0, -1])
def test_invalid_token_expiration(expires_in):
    with pytest.raises(ValidationError):
        TokenResponse(
            access_token="example-access-token",
            refresh_token=generate_refresh_token(),
            expires_in=expires_in
        )


def test_invalid_token_type():
    with pytest.raises(ValidationError):
        TokenResponse(
            access_token="example-access-token",
            refresh_token=generate_refresh_token(),
            token_type="basic",
            expires_in=1800
        )


def test_invalid_refresh_token_response():
    with pytest.raises(ValidationError):
        TokenResponse(
            access_token="example-access-token",
            refresh_token="invalid-token",
            expires_in=1800
        )

# Sensitive token representation tests


def test_refresh_request_hides_token_representation():

    token = "a" * 43

    request = RefreshRequest(
        refresh_token=token
    )

    assert token not in repr(request)

    assert token not in str(request)

    assert request.refresh_token == token


def test_logout_request_hides_token_representation():

    token = "a" * 43

    request = LogoutRequest(
        refresh_token=token
    )

    assert token not in repr(request)

    assert token not in str(request)

    assert request.refresh_token == token


def test_token_response_hides_sensitive_representation():

    access_token = "dummy-access-token"

    refresh_token = "a" * 43

    response = TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=1800
    )

    assert access_token not in repr(response)

    assert refresh_token not in repr(response)

    assert access_token not in str(response)

    assert refresh_token not in str(response)


def test_token_response_preserves_serialization():

    access_token = "dummy-access-token"

    refresh_token = "a" * 43

    response = TokenResponse(
        access_token=access_token,
        refresh_token=refresh_token,
        expires_in=1800
    )

    assert response.model_dump() == {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "expires_in": 1800
    }