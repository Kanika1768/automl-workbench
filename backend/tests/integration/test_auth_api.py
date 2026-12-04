import pytest
from app.config import get_settings
from fastapi.testclient import TestClient
from datetime import datetime, timedelta, timezone
from app.core.security import generate_refresh_token
from app.database import get_db
from app.main import app
from uuid import UUID, uuid4

from sqlalchemy import select, text

from app.models import User, RefreshSession

from app.core.security import (
    verify_password,
    decode_access_token,
    hash_refresh_token,
    create_access_token
)
pytestmark = pytest.mark.integration


@pytest.fixture
def client(db_session):
    """
    Create a test client using the isolated
    PostgreSQL test database session.
    """

    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(app) as test_client:
            yield test_client

    finally:
        app.dependency_overrides.pop(get_db, None)


def test_api_client_health(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "healthy"}

AUTH_PREFIX = "/api/v1/auth"


def registration_payload(**overrides):

    payload = {
        "full_name": "API Test User",
        "email": f"{uuid4()}@example.com",
        "password": "ExamplePassword123!"
    }

    payload.update(overrides)

    return payload


def register_account(client, payload=None):

    if payload is None:
        payload = registration_payload()

    response = client.post(
        f"{AUTH_PREFIX}/register",
        json=payload
    )

    assert response.status_code == 201

    return payload, response.json()


def assert_no_cache(response):

    assert response.headers["cache-control"] == "no-store"

    assert response.headers["pragma"] == "no-cache"


def assert_validation_error(response):

    assert response.status_code == 422

    assert response.json() == {
        "detail": "Invalid request data."
    }
# Registration API tests


def test_registration_uses_test_database(
    client,
    db_session
):

    database_name = db_session.execute(
        text("SELECT current_database()")
    ).scalar_one()

    assert database_name == "automl_workbench_test"

    payload, body = register_account(client)

    user = db_session.execute(
        select(User).where(
            User.email == payload["email"]
        )
    ).scalar_one()

    assert str(user.id) == body["id"]


def test_successful_registration(client):

    payload = registration_payload()

    response = client.post(
        f"{AUTH_PREFIX}/register",
        json=payload
    )

    assert response.status_code == 201

    body = response.json()

    assert UUID(body["id"])

    assert body["full_name"] == payload["full_name"]

    assert body["email"] == payload["email"]

    assert body["is_active"] is True

    assert body["created_at"]

    assert body["updated_at"]


def test_registration_response_excludes_password(
    client
):

    payload, body = register_account(client)

    assert set(body) == {
        "id",
        "full_name",
        "email",
        "is_active",
        "created_at",
        "updated_at"
    }


def test_registration_stores_hashed_password(
    client,
    db_session
):

    payload, body = register_account(client)

    user = db_session.execute(
        select(User).where(
            User.id == UUID(body["id"])
        )
    ).scalar_one()

    assert user.hashed_password != payload["password"]

    assert user.hashed_password.startswith(
        "$argon2id$"
    )

    assert verify_password(
        payload["password"],
        user.hashed_password
    )


def test_registration_normalizes_input(client):

    email = f"{uuid4()}@example.com"

    payload = registration_payload(
        full_name="  API Test User  ",
        email=email.upper()
    )

    _, body = register_account(
        client,
        payload
    )

    assert body["full_name"] == "API Test User"

    assert body["email"] == email.lower()


def test_duplicate_registration(client):

    payload, _ = register_account(client)

    response = client.post(
        f"{AUTH_PREFIX}/register",
        json=payload
    )

    assert response.status_code == 409

    assert response.json() == {
        "detail": "Email address is already registered."
    }


def test_case_insensitive_duplicate_registration(
    client
):

    payload, _ = register_account(client)

    payload["email"] = payload["email"].upper()

    response = client.post(
        f"{AUTH_PREFIX}/register",
        json=payload
    )

    assert response.status_code == 409


def test_registration_cache_control(client):

    response = client.post(
        f"{AUTH_PREFIX}/register",
        json=registration_payload()
    )

    assert response.status_code == 201

    assert_no_cache(response)


@pytest.mark.parametrize(
    "invalid_fields",
    [
        {"full_name": "A"},
        {"email": "invalid-email"},
        {"password": "Secret123"},
        {"full_name": ""},
        {"password": "x" * 129}
    ]
)
def test_invalid_registration(
    client,
    invalid_fields
):

    payload = registration_payload(
        **invalid_fields
    )

    response = client.post(
        f"{AUTH_PREFIX}/register",
        json=payload
    )

    assert_validation_error(response)


@pytest.mark.parametrize(
    "missing_field",
    [
        "full_name",
        "email",
        "password"
    ]
)
def test_registration_missing_required_field(
    client,
    missing_field
):

    payload = registration_payload()

    del payload[missing_field]

    response = client.post(
        f"{AUTH_PREFIX}/register",
        json=payload
    )

    assert_validation_error(response)


@pytest.mark.parametrize(
    "unexpected_field",
    [
        "is_admin",
        "is_active",
        "hashed_password",
        "id"
    ]
)
def test_registration_rejects_unexpected_fields(
    client,
    unexpected_field
):

    payload = registration_payload()

    payload[unexpected_field] = True

    response = client.post(
        f"{AUTH_PREFIX}/register",
        json=payload
    )

    assert_validation_error(response)


def test_registration_validation_does_not_leak_password(
    client
):

    secret_password = "Sensitive123"

    payload = registration_payload(
        password=secret_password
    )

    response = client.post(
        f"{AUTH_PREFIX}/register",
        json=payload
    )

    assert_validation_error(response)

    assert secret_password not in response.text


def test_invalid_registration_does_not_create_user(
    client,
    db_session
):

    payload = registration_payload(
        password="short"
    )

    response = client.post(
        f"{AUTH_PREFIX}/register",
        json=payload
    )

    assert_validation_error(response)

    user = db_session.execute(
        select(User).where(
            User.email == payload["email"]
        )
    ).scalar_one_or_none()

    assert user is None

# Login and profile API helpers


@pytest.fixture
def registered_account(client):

    return register_account(client)


def login_payload(registration_data, **overrides):

    payload = {
        "email": registration_data["email"],
        "password": registration_data["password"]
    }

    payload.update(overrides)

    return payload


def login_account(client, registration_data):

    response = client.post(
        f"{AUTH_PREFIX}/login",
        json=login_payload(registration_data)
    )

    assert response.status_code == 200

    return response.json()


def authorization_headers(access_token):

    return {
        "Authorization": f"Bearer {access_token}"
    }


def assert_unauthorized(response, detail):

    assert response.status_code == 401

    assert response.json() == {
        "detail": detail
    }

    assert response.headers["www-authenticate"] == "Bearer"

# Login API tests


def test_successful_login(
    client,
    registered_account
):

    payload, _ = registered_account

    response = client.post(
        f"{AUTH_PREFIX}/login",
        json=login_payload(payload)
    )

    assert response.status_code == 200

    body = response.json()

    assert set(body) == {
        "access_token",
        "refresh_token",
        "token_type",
        "expires_in"
    }

    assert body["access_token"]

    assert len(body["refresh_token"]) == 43

    assert body["token_type"] == "bearer"

    assert body["expires_in"] == (
    get_settings().access_token_expire_minutes * 60
    )

def test_login_access_token_identifies_user(
    client,
    registered_account
):

    payload, user = registered_account

    tokens = login_account(client, payload)

    user_id = decode_access_token(
        tokens["access_token"]
    )

    assert user_id == UUID(user["id"])


def test_login_creates_refresh_session(
    client,
    db_session,
    registered_account
):

    payload, user = registered_account

    tokens = login_account(client, payload)

    token_hash = hash_refresh_token(
        tokens["refresh_token"]
    )

    session = db_session.execute(
        select(RefreshSession).where(
            RefreshSession.token_hash == token_hash
        )
    ).scalar_one()

    assert session.user_id == UUID(user["id"])

    assert session.token_hash != tokens["refresh_token"]

    assert session.used_at is None

    assert session.revoked_at is None


def test_login_normalizes_email(
    client,
    registered_account
):

    payload, _ = registered_account

    response = client.post(
        f"{AUTH_PREFIX}/login",
        json=login_payload(
            payload,
            email=payload["email"].upper()
        )
    )

    assert response.status_code == 200


def test_login_wrong_password(
    client,
    registered_account
):

    payload, _ = registered_account

    response = client.post(
        f"{AUTH_PREFIX}/login",
        json=login_payload(
            payload,
            password="IncorrectPassword123!"
        )
    )

    assert_unauthorized(
        response,
        "Invalid email or password."
    )


def test_login_nonexistent_user(client):

    response = client.post(
        f"{AUTH_PREFIX}/login",
        json={
            "email": f"{uuid4()}@example.com",
            "password": "ExamplePassword123!"
        }
    )

    assert_unauthorized(
        response,
        "Invalid email or password."
    )


def test_inactive_user_cannot_login(
    client,
    db_session,
    registered_account
):

    payload, user_data = registered_account

    user = db_session.get(
        User,
        UUID(user_data["id"])
    )

    user.is_active = False

    db_session.commit()

    response = client.post(
        f"{AUTH_PREFIX}/login",
        json=login_payload(payload)
    )

    assert_unauthorized(
        response,
        "Invalid email or password."
    )


def test_failed_login_creates_no_refresh_session(
    client,
    db_session,
    registered_account
):

    payload, user = registered_account

    response = client.post(
        f"{AUTH_PREFIX}/login",
        json=login_payload(
            payload,
            password="IncorrectPassword123!"
        )
    )

    assert response.status_code == 401

    sessions = db_session.execute(
        select(RefreshSession).where(
            RefreshSession.user_id == UUID(user["id"])
        )
    ).scalars().all()

    assert sessions == []


def test_login_cache_control(
    client,
    registered_account
):

    payload, _ = registered_account

    response = client.post(
        f"{AUTH_PREFIX}/login",
        json=login_payload(payload)
    )

    assert response.status_code == 200

    assert_no_cache(response)


@pytest.mark.parametrize(
    "invalid_fields",
    [
        {"email": "invalid-email"},
        {"password": ""},
        {"password": "x" * 129}
    ]
)
def test_invalid_login_input(
    client,
    invalid_fields
):

    payload = login_payload(
        registration_payload(),
        **invalid_fields
    )

    response = client.post(
        f"{AUTH_PREFIX}/login",
        json=payload
    )

    assert_validation_error(response)


@pytest.mark.parametrize(
    "missing_field",
    ["email", "password"]
)
def test_login_missing_required_field(
    client,
    missing_field
):

    payload = login_payload(
        registration_payload()
    )

    del payload[missing_field]

    response = client.post(
        f"{AUTH_PREFIX}/login",
        json=payload
    )

    assert_validation_error(response)


def test_login_rejects_unexpected_fields(client):

    payload = login_payload(
        registration_payload()
    )

    payload["is_admin"] = True

    response = client.post(
        f"{AUTH_PREFIX}/login",
        json=payload
    )

    assert_validation_error(response)


def test_login_validation_does_not_leak_password(
    client
):

    secret_password = "SensitivePassword123!"

    response = client.post(
        f"{AUTH_PREFIX}/login",
        json={
            "email": "invalid-email",
            "password": secret_password
        }
    )

    assert_validation_error(response)

    assert secret_password not in response.text

# Protected profile API tests


def test_authenticated_profile(
    client,
    registered_account
):

    payload, user = registered_account

    tokens = login_account(client, payload)

    response = client.get(
        f"{AUTH_PREFIX}/me",
        headers=authorization_headers(
            tokens["access_token"]
        )
    )

    assert response.status_code == 200

    assert response.json() == user


def test_profile_without_access_token(client):

    response = client.get(
        f"{AUTH_PREFIX}/me"
    )

    assert_unauthorized(
        response,
        "Could not validate credentials."
    )


def test_profile_with_invalid_access_token(client):

    response = client.get(
        f"{AUTH_PREFIX}/me",
        headers=authorization_headers(
            "invalid-access-token"
        )
    )

    assert_unauthorized(
        response,
        "Could not validate credentials."
    )


def test_refresh_token_cannot_access_profile(
    client,
    registered_account
):

    payload, _ = registered_account

    tokens = login_account(client, payload)

    response = client.get(
        f"{AUTH_PREFIX}/me",
        headers=authorization_headers(
            tokens["refresh_token"]
        )
    )

    assert_unauthorized(
        response,
        "Could not validate credentials."
    )


def test_nonexistent_user_cannot_access_profile(
    client
):

    access_token = create_access_token(uuid4())

    response = client.get(
        f"{AUTH_PREFIX}/me",
        headers=authorization_headers(
            access_token
        )
    )

    assert_unauthorized(
        response,
        "Could not validate credentials."
    )


def test_inactive_user_cannot_access_profile(
    client,
    db_session,
    registered_account
):

    payload, user_data = registered_account

    tokens = login_account(client, payload)

    user = db_session.get(
        User,
        UUID(user_data["id"])
    )

    user.is_active = False

    db_session.commit()

    response = client.get(
        f"{AUTH_PREFIX}/me",
        headers=authorization_headers(
            tokens["access_token"]
        )
    )

    assert_unauthorized(
        response,
        "Could not validate credentials."
    )


def test_profile_returns_correct_user(
    client,
    registered_account
):

    first_payload, first_user = registered_account

    second_payload, second_user = register_account(
        client
    )

    first_tokens = login_account(
        client,
        first_payload
    )

    second_tokens = login_account(
        client,
        second_payload
    )

    first_response = client.get(
        f"{AUTH_PREFIX}/me",
        headers=authorization_headers(
            first_tokens["access_token"]
        )
    )

    second_response = client.get(
        f"{AUTH_PREFIX}/me",
        headers=authorization_headers(
            second_tokens["access_token"]
        )
    )

    assert first_response.status_code == 200

    assert second_response.status_code == 200

    assert first_response.json() == first_user

    assert second_response.json() == second_user

    assert first_user["id"] != second_user["id"]


def test_profile_cache_control(
    client,
    registered_account
):

    payload, _ = registered_account

    tokens = login_account(client, payload)

    response = client.get(
        f"{AUTH_PREFIX}/me",
        headers=authorization_headers(
            tokens["access_token"]
        )
    )

    assert response.status_code == 200

    assert_no_cache(response)

# Refresh token API helpers


@pytest.fixture
def authenticated_account(
    client,
    registered_account
):

    payload, user = registered_account

    tokens = login_account(client, payload)

    return payload, user, tokens


def refresh_account(client, refresh_token):

    return client.post(
        f"{AUTH_PREFIX}/refresh",
        json={"refresh_token": refresh_token}
    )


def get_refresh_session(db_session, refresh_token):

    return db_session.execute(
        select(RefreshSession).where(
            RefreshSession.token_hash
            == hash_refresh_token(refresh_token)
        ).execution_options(populate_existing=True)
    ).scalar_one()


def assert_invalid_refresh_token(response):

    assert_unauthorized(
        response,
        "Invalid refresh token."
    )

# Refresh API tests


def test_successful_token_refresh(
    client,
    authenticated_account
):

    _, user, tokens = authenticated_account

    response = refresh_account(
        client,
        tokens["refresh_token"]
    )

    assert response.status_code == 200

    body = response.json()

    assert set(body) == {
        "access_token",
        "refresh_token",
        "token_type",
        "expires_in"
    }

    assert body["access_token"] != tokens["access_token"]

    assert body["refresh_token"] != tokens["refresh_token"]

    assert body["token_type"] == "bearer"

    assert body["expires_in"] == tokens["expires_in"]

    assert decode_access_token(
        body["access_token"]
    ) == UUID(user["id"])


def test_refresh_consumes_original_token(
    client,
    db_session,
    authenticated_account
):

    _, _, tokens = authenticated_account

    response = refresh_account(
        client,
        tokens["refresh_token"]
    )

    assert response.status_code == 200

    original_session = get_refresh_session(
        db_session,
        tokens["refresh_token"]
    )

    assert original_session.used_at is not None


def test_refresh_preserves_session_family(
    client,
    db_session,
    authenticated_account
):

    _, _, tokens = authenticated_account

    original_session = get_refresh_session(
        db_session,
        tokens["refresh_token"]
    )

    response = refresh_account(
        client,
        tokens["refresh_token"]
    )

    assert response.status_code == 200

    replacement_session = get_refresh_session(
        db_session,
        response.json()["refresh_token"]
    )

    assert replacement_session.id != original_session.id

    assert replacement_session.family_id == (
        original_session.family_id
    )

    assert replacement_session.user_id == (
        original_session.user_id
    )

    assert replacement_session.used_at is None

    assert replacement_session.revoked_at is None


def test_refresh_preserves_original_expiry(
    client,
    db_session,
    authenticated_account
):

    _, _, tokens = authenticated_account

    original_session = get_refresh_session(
        db_session,
        tokens["refresh_token"]
    )

    original_expiry = original_session.expires_at

    response = refresh_account(
        client,
        tokens["refresh_token"]
    )

    assert response.status_code == 200

    replacement_session = get_refresh_session(
        db_session,
        response.json()["refresh_token"]
    )

    assert replacement_session.expires_at == original_expiry


def test_refreshed_access_token_can_access_profile(
    client,
    authenticated_account
):

    _, user, tokens = authenticated_account

    response = refresh_account(
        client,
        tokens["refresh_token"]
    )

    assert response.status_code == 200

    new_tokens = response.json()

    profile_response = client.get(
        f"{AUTH_PREFIX}/me",
        headers=authorization_headers(
            new_tokens["access_token"]
        )
    )

    assert profile_response.status_code == 200

    assert profile_response.json() == user


def test_refresh_token_reuse_is_rejected(
    client,
    authenticated_account
):

    _, _, tokens = authenticated_account

    original_token = tokens["refresh_token"]

    first_response = refresh_account(
        client,
        original_token
    )

    assert first_response.status_code == 200

    second_response = refresh_account(
        client,
        original_token
    )

    assert_invalid_refresh_token(second_response)


def test_refresh_reuse_revokes_entire_family(
    client,
    db_session,
    authenticated_account
):

    _, _, tokens = authenticated_account

    original_token = tokens["refresh_token"]

    response = refresh_account(
        client,
        original_token
    )

    assert response.status_code == 200

    replacement_token = response.json()["refresh_token"]

    reuse_response = refresh_account(
        client,
        original_token
    )

    assert_invalid_refresh_token(reuse_response)

    original_session = get_refresh_session(
        db_session,
        original_token
    )

    sessions = db_session.execute(
        select(RefreshSession).where(
            RefreshSession.family_id
            == original_session.family_id
        ).execution_options(populate_existing=True)
    ).scalars().all()

    assert len(sessions) == 2

    assert all(
        session.revoked_at is not None
        for session in sessions
    )

    replacement_response = refresh_account(
        client,
        replacement_token
    )

    assert_invalid_refresh_token(replacement_response)


def test_refresh_reuse_preserves_independent_session(
    client,
    authenticated_account
):

    payload, _, first_tokens = authenticated_account

    second_tokens = login_account(client, payload)

    first_response = refresh_account(
        client,
        first_tokens["refresh_token"]
    )

    assert first_response.status_code == 200

    reuse_response = refresh_account(
        client,
        first_tokens["refresh_token"]
    )

    assert_invalid_refresh_token(reuse_response)

    independent_response = refresh_account(
        client,
        second_tokens["refresh_token"]
    )

    assert independent_response.status_code == 200


def test_unknown_refresh_token_is_rejected(client):

    response = refresh_account(
        client,
        generate_refresh_token()
    )

    assert_invalid_refresh_token(response)


def test_expired_refresh_token_is_rejected(
    client,
    db_session,
    authenticated_account
):

    _, _, tokens = authenticated_account

    session = get_refresh_session(
        db_session,
        tokens["refresh_token"]
    )

    now = datetime.now(timezone.utc)

    session.created_at = now - timedelta(days=8)

    session.expires_at = now - timedelta(days=1)

    db_session.commit()

    response = refresh_account(
        client,
        tokens["refresh_token"]
    )

    assert_invalid_refresh_token(response)


def test_revoked_refresh_token_is_rejected(
    client,
    db_session,
    authenticated_account
):

    _, _, tokens = authenticated_account

    session = get_refresh_session(
        db_session,
        tokens["refresh_token"]
    )

    session.revoked_at = datetime.now(timezone.utc)

    db_session.commit()

    response = refresh_account(
        client,
        tokens["refresh_token"]
    )

    assert_invalid_refresh_token(response)


def test_inactive_user_cannot_refresh(
    client,
    db_session,
    authenticated_account
):

    _, user_data, tokens = authenticated_account

    user = db_session.get(
        User,
        UUID(user_data["id"])
    )

    user.is_active = False

    db_session.commit()

    response = refresh_account(
        client,
        tokens["refresh_token"]
    )

    assert_invalid_refresh_token(response)


def test_refresh_cache_control(
    client,
    authenticated_account
):

    _, _, tokens = authenticated_account

    response = refresh_account(
        client,
        tokens["refresh_token"]
    )

    assert response.status_code == 200

    assert_no_cache(response)


@pytest.mark.parametrize(
    "invalid_token",
    [
        "",
        "short-token",
        "a" * 42,
        "a" * 44,
        "!" * 43,
        None
    ]
)
def test_invalid_refresh_token_format(
    client,
    invalid_token
):

    response = refresh_account(
        client,
        invalid_token
    )

    assert_validation_error(response)


def test_refresh_missing_required_field(client):

    response = client.post(
        f"{AUTH_PREFIX}/refresh",
        json={}
    )

    assert_validation_error(response)


def test_refresh_rejects_unexpected_fields(client):

    response = client.post(
        f"{AUTH_PREFIX}/refresh",
        json={
            "refresh_token": generate_refresh_token(),
            "is_admin": True
        }
    )

    assert_validation_error(response)


def test_refresh_validation_does_not_leak_token(client):

    sensitive_token = "SensitiveRefreshToken123!"

    response = refresh_account(
        client,
        sensitive_token
    )

    assert_validation_error(response)

    assert sensitive_token not in response.text

# Logout API helpers


def logout_account(client, refresh_token):

    return client.post(
        f"{AUTH_PREFIX}/logout",
        json={"refresh_token": refresh_token}
    )


def assert_successful_logout(response):

    assert response.status_code == 204

    assert response.content == b""

# Logout API tests


def test_successful_logout(
    client,
    authenticated_account
):

    _, _, tokens = authenticated_account

    response = logout_account(
        client,
        tokens["refresh_token"]
    )

    assert_successful_logout(response)


def test_logout_revokes_refresh_session(
    client,
    db_session,
    authenticated_account
):

    _, _, tokens = authenticated_account

    response = logout_account(
        client,
        tokens["refresh_token"]
    )

    assert_successful_logout(response)

    session = get_refresh_session(
        db_session,
        tokens["refresh_token"]
    )

    assert session.revoked_at is not None


def test_logged_out_token_cannot_refresh(
    client,
    authenticated_account
):

    _, _, tokens = authenticated_account

    response = logout_account(
        client,
        tokens["refresh_token"]
    )

    assert_successful_logout(response)

    refresh_response = refresh_account(
        client,
        tokens["refresh_token"]
    )

    assert_invalid_refresh_token(refresh_response)


def test_logout_revokes_entire_session_family(
    client,
    db_session,
    authenticated_account
):

    _, _, tokens = authenticated_account

    original_token = tokens["refresh_token"]

    refresh_response = refresh_account(
        client,
        original_token
    )

    assert refresh_response.status_code == 200

    replacement_token = (
        refresh_response.json()["refresh_token"]
    )

    response = logout_account(
        client,
        replacement_token
    )

    assert_successful_logout(response)

    original_session = get_refresh_session(
        db_session,
        original_token
    )

    replacement_session = get_refresh_session(
        db_session,
        replacement_token
    )

    assert original_session.revoked_at is not None

    assert replacement_session.revoked_at is not None

    assert_invalid_refresh_token(
        refresh_account(client, original_token)
    )

    assert_invalid_refresh_token(
        refresh_account(client, replacement_token)
    )


def test_logout_using_consumed_refresh_token(
    client,
    authenticated_account
):

    _, _, tokens = authenticated_account

    original_token = tokens["refresh_token"]

    refresh_response = refresh_account(
        client,
        original_token
    )

    assert refresh_response.status_code == 200

    replacement_token = (
        refresh_response.json()["refresh_token"]
    )

    response = logout_account(
        client,
        original_token
    )

    assert_successful_logout(response)

    assert_invalid_refresh_token(
        refresh_account(client, replacement_token)
    )


def test_repeated_logout_is_idempotent(
    client,
    db_session,
    authenticated_account
):

    _, _, tokens = authenticated_account

    refresh_token = tokens["refresh_token"]

    first_response = logout_account(
        client,
        refresh_token
    )

    assert_successful_logout(first_response)

    session = get_refresh_session(
        db_session,
        refresh_token
    )

    original_revocation_time = session.revoked_at

    assert original_revocation_time is not None

    second_response = logout_account(
        client,
        refresh_token
    )

    assert_successful_logout(second_response)

    session = get_refresh_session(
        db_session,
        refresh_token
    )

    assert session.revoked_at == (
        original_revocation_time
    )


def test_unknown_refresh_token_logout(client):

    response = logout_account(
        client,
        generate_refresh_token()
    )

    assert_successful_logout(response)


def test_logout_preserves_independent_session(
    client,
    authenticated_account
):

    payload, _, first_tokens = authenticated_account

    second_tokens = login_account(client, payload)

    response = logout_account(
        client,
        first_tokens["refresh_token"]
    )

    assert_successful_logout(response)

    independent_response = refresh_account(
        client,
        second_tokens["refresh_token"]
    )

    assert independent_response.status_code == 200


def test_logout_does_not_affect_other_user(
    client,
    authenticated_account
):

    _, _, first_tokens = authenticated_account

    second_payload, _ = register_account(client)

    second_tokens = login_account(
        client,
        second_payload
    )

    response = logout_account(
        client,
        first_tokens["refresh_token"]
    )

    assert_successful_logout(response)

    second_response = refresh_account(
        client,
        second_tokens["refresh_token"]
    )

    assert second_response.status_code == 200


def test_logout_with_expired_refresh_token(
    client,
    db_session,
    authenticated_account
):

    _, _, tokens = authenticated_account

    refresh_token = tokens["refresh_token"]

    session = get_refresh_session(
        db_session,
        refresh_token
    )

    now = datetime.now(timezone.utc)

    session.created_at = now - timedelta(days=8)

    session.expires_at = now - timedelta(days=1)

    db_session.commit()

    response = logout_account(
        client,
        refresh_token
    )

    assert_successful_logout(response)

    session = get_refresh_session(
        db_session,
        refresh_token
    )

    assert session.revoked_at is not None


def test_inactive_user_can_logout(
    client,
    db_session,
    authenticated_account
):

    _, user_data, tokens = authenticated_account

    user = db_session.get(
        User,
        UUID(user_data["id"])
    )

    user.is_active = False

    db_session.commit()

    response = logout_account(
        client,
        tokens["refresh_token"]
    )

    assert_successful_logout(response)

    session = get_refresh_session(
        db_session,
        tokens["refresh_token"]
    )

    assert session.revoked_at is not None


def test_access_token_remains_valid_after_logout(
    client,
    authenticated_account
):

    _, user, tokens = authenticated_account

    response = logout_account(
        client,
        tokens["refresh_token"]
    )

    assert_successful_logout(response)

    profile_response = client.get(
        f"{AUTH_PREFIX}/me",
        headers=authorization_headers(
            tokens["access_token"]
        )
    )

    assert profile_response.status_code == 200

    assert profile_response.json() == user


@pytest.mark.parametrize(
    "invalid_token",
    [
        "",
        "short-token",
        "a" * 42,
        "a" * 44,
        "!" * 43,
        None
    ]
)
def test_invalid_logout_token_format(
    client,
    invalid_token
):

    response = logout_account(
        client,
        invalid_token
    )

    assert_validation_error(response)


def test_logout_missing_required_field(client):

    response = client.post(
        f"{AUTH_PREFIX}/logout",
        json={}
    )

    assert_validation_error(response)


def test_logout_rejects_unexpected_fields(client):

    response = client.post(
        f"{AUTH_PREFIX}/logout",
        json={
            "refresh_token": generate_refresh_token(),
            "is_admin": True
        }
    )

    assert_validation_error(response)


def test_logout_validation_does_not_leak_token(
    client
):

    sensitive_token = "SensitiveLogoutToken123!"

    response = logout_account(
        client,
        sensitive_token
    )

    assert_validation_error(response)

    assert sensitive_token not in response.text