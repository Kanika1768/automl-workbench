
from datetime import datetime, timedelta, timezone
from http.cookies import SimpleCookie
from uuid import UUID, uuid4

import pytest

from fastapi.testclient import TestClient
from sqlalchemy import select

from app.config import get_settings
from app.database import get_db
from app.main import app
from app.models import User, RefreshSession

from app.core.security import (
    decode_access_token,
    generate_refresh_token,
    hash_refresh_token
)


pytestmark = pytest.mark.integration

AUTH_PREFIX = "/api/v1/auth"
BROWSER_PREFIX = f"{AUTH_PREFIX}/browser"

COOKIE_NAME = "automl_refresh_token"
COOKIE_PATH = BROWSER_PREFIX

TRUSTED_ORIGIN = get_settings().browser_origin

ORIGIN_HEADERS = {
    "Origin": TRUSTED_ORIGIN
}


# Test fixtures

@pytest.fixture
def client(db_session):

    def override_get_db():
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    try:
        with TestClient(
            app,
            base_url=TRUSTED_ORIGIN
        ) as test_client:

            yield test_client

    finally:
        app.dependency_overrides.pop(get_db, None)


@pytest.fixture
def registered_account(client):

    payload = {
        "full_name": "Browser Test User",
        "email": f"{uuid4()}@example.com",
        "password": "BrowserTestPassword123!"
    }

    response = client.post(
        f"{AUTH_PREFIX}/register",
        json=payload
    )

    assert response.status_code == 201

    return payload, response.json()


# Test helpers

def browser_login(client, account, **overrides):

    payload = {
        "email": account["email"],
        "password": account["password"]
    }

    payload.update(overrides)

    return client.post(
        f"{BROWSER_PREFIX}/login",
        json=payload,
        headers=ORIGIN_HEADERS
    )


def browser_refresh(client):

    return client.post(
        f"{BROWSER_PREFIX}/refresh",
        headers=ORIGIN_HEADERS
    )


def browser_logout(client):

    return client.post(
        f"{BROWSER_PREFIX}/logout",
        headers=ORIGIN_HEADERS
    )


def read_response_cookie(response):

    cookies = SimpleCookie()

    cookies.load(
        response.headers["set-cookie"]
    )

    return cookies[COOKIE_NAME]


def get_refresh_session(db_session, token):

    return db_session.execute(
        select(RefreshSession)
        .where(
            RefreshSession.token_hash
            == hash_refresh_token(token)
        )
        .execution_options(
            populate_existing=True
        )
    ).scalar_one()


def replace_client_cookie(client, token):

    client.cookies.clear()

    client.cookies.set(
        COOKIE_NAME,
        token,
        path=COOKIE_PATH
    )


def assert_no_cache(response):

    assert response.headers["cache-control"] == (
        "no-store"
    )

    assert response.headers["pragma"] == "no-cache"


def assert_browser_token_response(response):

    assert response.status_code == 200

    body = response.json()

    assert set(body) == {
        "access_token",
        "token_type",
        "expires_in"
    }

    assert body["access_token"]
    assert body["token_type"] == "bearer"

    assert body["expires_in"] == (
        get_settings().access_token_expire_minutes * 60
    )

    assert_no_cache(response)


def assert_invalid_refresh(response):

    assert response.status_code == 401

    assert response.json() == {
        "detail": "Invalid refresh token."
    }

    assert response.headers["www-authenticate"] == (
        "Bearer"
    )

    assert read_response_cookie(response)["max-age"] == "0"

    assert_no_cache(response)


@pytest.fixture
def authenticated_account(
    client,
    registered_account
):

    payload, user = registered_account

    response = browser_login(
        client,
        payload
    )

    assert_browser_token_response(response)

    token = read_response_cookie(response).value

    return payload, user, response.json(), token


# Browser login tests

class TestBrowserLogin:

    def test_successful_login(
        self,
        client,
        registered_account
    ):

        payload, _ = registered_account

        response = browser_login(client, payload)

        assert_browser_token_response(response)

    def test_refresh_token_is_not_exposed_in_json(
        self,
        client,
        registered_account
    ):

        payload, _ = registered_account

        response = browser_login(client, payload)

        token = read_response_cookie(response).value

        assert "refresh_token" not in response.json()
        assert token not in response.text

    def test_login_sets_secure_cookie_attributes(
        self,
        client,
        registered_account
    ):

        payload, _ = registered_account

        response = browser_login(client, payload)

        cookie = read_response_cookie(response)

        assert len(cookie.value) == 43
        assert cookie["httponly"]
        assert cookie["samesite"] == "strict"
        assert cookie["path"] == COOKIE_PATH
        assert cookie["domain"] == ""

        assert bool(cookie["secure"]) == (
            get_settings().browser_cookie_secure
        )

        assert 0 < int(cookie["max-age"]) <= (
            get_settings().refresh_token_expire_days
            * 86400
        )

    def test_login_persists_hashed_refresh_token(
        self,
        db_session,
        authenticated_account
    ):

        _, user, _, token = authenticated_account

        session = get_refresh_session(
            db_session,
            token
        )

        assert session.user_id == UUID(user["id"])
        assert session.token_hash != token
        assert session.used_at is None
        assert session.revoked_at is None

    def test_access_token_identifies_correct_user(
        self,
        authenticated_account
    ):

        _, user, tokens, _ = authenticated_account

        assert decode_access_token(
            tokens["access_token"]
        ) == UUID(user["id"])

    def test_access_token_can_retrieve_profile(
        self,
        client,
        authenticated_account
    ):

        _, user, tokens, _ = authenticated_account

        response = client.get(
            f"{AUTH_PREFIX}/me",
            headers={
                "Authorization":
                    f"Bearer {tokens['access_token']}"
            }
        )

        assert response.status_code == 200
        assert response.json() == user

    def test_cookie_alone_cannot_access_profile(
        self,
        client,
        authenticated_account
    ):

        response = client.get(
            f"{AUTH_PREFIX}/me"
        )

        assert response.status_code == 401

    def test_wrong_password(
        self,
        client,
        registered_account
    ):

        payload, _ = registered_account

        response = browser_login(
            client,
            payload,
            password="IncorrectPassword123!"
        )

        assert response.status_code == 401

        assert response.json() == {
            "detail": "Invalid email or password."
        }

        assert "set-cookie" not in response.headers

        assert_no_cache(response)

    def test_nonexistent_user(self, client):

        response = browser_login(
            client,
            {
                "email": f"{uuid4()}@example.com",
                "password": "BrowserTestPassword123!"
            }
        )

        assert response.status_code == 401
        assert "set-cookie" not in response.headers

    def test_inactive_user_cannot_login(
        self,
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

        response = browser_login(client, payload)

        assert response.status_code == 401

    def test_failed_login_creates_no_session(
        self,
        client,
        db_session,
        registered_account
    ):

        payload, user = registered_account

        response = browser_login(
            client,
            payload,
            password="IncorrectPassword123!"
        )

        assert response.status_code == 401

        sessions = db_session.execute(
            select(RefreshSession).where(
                RefreshSession.user_id
                == UUID(user["id"])
            )
        ).scalars().all()

        assert sessions == []

    @pytest.mark.parametrize(
        "invalid_fields",
        [
            {"email": "invalid-email"},
            {"password": ""},
            {"password": "x" * 129},
            {"is_admin": True}
        ]
    )
    def test_invalid_login_payload(
        self,
        client,
        registered_account,
        invalid_fields
    ):

        payload, _ = registered_account

        response = browser_login(
            client,
            payload,
            **invalid_fields
        )

        assert response.status_code == 422

        assert response.json() == {
            "detail": "Invalid request data."
        }


# Browser origin protection tests

class TestBrowserOriginProtection:

    @pytest.mark.parametrize(
        "endpoint",
        ["login", "refresh", "logout"]
    )
    @pytest.mark.parametrize(
        "origin",
        [
            None,
            "null",
            "https://malicious.example",
            "http://localhost:5173",
            "http://127.0.0.1:3000"
        ]
    )
    def test_rejects_untrusted_origin(
        self,
        client,
        registered_account,
        endpoint,
        origin
    ):

        payload, _ = registered_account

        headers = {}

        if origin is not None:
            headers["Origin"] = origin

        kwargs = {"headers": headers}

        if endpoint == "login":

            kwargs["json"] = {
                "email": payload["email"],
                "password": payload["password"]
            }

        response = client.post(
            f"{BROWSER_PREFIX}/{endpoint}",
            **kwargs
        )

        assert response.status_code == 403

        assert response.json() == {
            "detail": "Untrusted request origin."
        }

        assert "set-cookie" not in response.headers

    def test_untrusted_refresh_does_not_consume_token(
        self,
        client,
        db_session,
        authenticated_account
    ):

        _, _, _, token = authenticated_account

        response = client.post(
            f"{BROWSER_PREFIX}/refresh",
            headers={
                "Origin": "https://malicious.example"
            }
        )

        assert response.status_code == 403

        session = get_refresh_session(
            db_session,
            token
        )

        assert session.used_at is None
        assert session.revoked_at is None

    def test_untrusted_logout_does_not_revoke_session(
        self,
        client,
        db_session,
        authenticated_account
    ):

        _, _, _, token = authenticated_account

        response = client.post(
            f"{BROWSER_PREFIX}/logout",
            headers={
                "Origin": "https://malicious.example"
            }
        )

        assert response.status_code == 403

        session = get_refresh_session(
            db_session,
            token
        )

        assert session.revoked_at is None


# Browser refresh tests

class TestBrowserRefresh:

    def test_successful_refresh(
        self,
        client,
        authenticated_account
    ):

        _, _, old_tokens, old_token = (
            authenticated_account
        )

        response = browser_refresh(client)

        assert_browser_token_response(response)

        new_token = read_response_cookie(response).value

        assert new_token != old_token

        assert response.json()["access_token"] != (
            old_tokens["access_token"]
        )

    def test_refresh_consumes_original_token(
        self,
        client,
        db_session,
        authenticated_account
    ):

        _, _, _, token = authenticated_account

        response = browser_refresh(client)

        assert response.status_code == 200

        session = get_refresh_session(
            db_session,
            token
        )

        assert session.used_at is not None

    def test_refresh_preserves_family_and_expiration(
        self,
        client,
        db_session,
        authenticated_account
    ):

        _, _, _, old_token = authenticated_account

        old_session = get_refresh_session(
            db_session,
            old_token
        )

        family_id = old_session.family_id
        expires_at = old_session.expires_at

        response = browser_refresh(client)

        assert response.status_code == 200

        new_token = read_response_cookie(response).value

        new_session = get_refresh_session(
            db_session,
            new_token
        )

        assert new_session.family_id == family_id
        assert new_session.expires_at == expires_at
        assert new_session.used_at is None
        assert new_session.revoked_at is None

    def test_cookie_lifetime_does_not_reset(
        self,
        client,
        db_session,
        authenticated_account
    ):

        _, _, _, token = authenticated_account

        session = get_refresh_session(
            db_session,
            token
        )

        session.expires_at = (
            datetime.now(timezone.utc)
            + timedelta(hours=2)
        )

        db_session.commit()

        response = browser_refresh(client)

        assert response.status_code == 200

        max_age = int(
            read_response_cookie(response)["max-age"]
        )

        assert 0 < max_age <= 7200

    def test_refreshed_access_token_identifies_user(
        self,
        client,
        authenticated_account
    ):

        _, user, _, _ = authenticated_account

        response = browser_refresh(client)

        assert response.status_code == 200

        assert decode_access_token(
            response.json()["access_token"]
        ) == UUID(user["id"])

    def test_missing_cookie(self, client):

        assert_invalid_refresh(
            browser_refresh(client)
        )

    @pytest.mark.parametrize(
        "token",
        [
            "",
            "short-token",
            "a" * 42,
            "a" * 44,
            "!" * 43
        ]
    )
    def test_malformed_cookie(self, client, token):

        replace_client_cookie(client, token)

        response = browser_refresh(client)

        assert_invalid_refresh(response)

    def test_unknown_cookie(self, client):

        replace_client_cookie(
            client,
            generate_refresh_token()
        )

        assert_invalid_refresh(
            browser_refresh(client)
        )

    def test_expired_session(
        self,
        client,
        db_session,
        authenticated_account
    ):

        _, _, _, token = authenticated_account

        session = get_refresh_session(
            db_session,
            token
        )

        now = datetime.now(timezone.utc)

        session.created_at = now - timedelta(days=8)
        session.expires_at = now - timedelta(days=1)

        db_session.commit()

        assert_invalid_refresh(
            browser_refresh(client)
        )

    def test_revoked_session(
        self,
        client,
        db_session,
        authenticated_account
    ):

        _, _, _, token = authenticated_account

        session = get_refresh_session(
            db_session,
            token
        )

        session.revoked_at = datetime.now(timezone.utc)

        db_session.commit()

        assert_invalid_refresh(
            browser_refresh(client)
        )

    def test_inactive_user_cannot_refresh(
        self,
        client,
        db_session,
        authenticated_account
    ):

        _, user_data, _, _ = authenticated_account

        user = db_session.get(
            User,
            UUID(user_data["id"])
        )

        user.is_active = False

        db_session.commit()

        assert_invalid_refresh(
            browser_refresh(client)
        )

    def test_reuse_revokes_session_family(
        self,
        client,
        db_session,
        authenticated_account
    ):

        _, _, _, original_token = authenticated_account

        response = browser_refresh(client)

        assert response.status_code == 200

        replacement_token = (
            read_response_cookie(response).value
        )

        replace_client_cookie(
            client,
            original_token
        )

        assert_invalid_refresh(
            browser_refresh(client)
        )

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

        replace_client_cookie(
            client,
            replacement_token
        )

        assert_invalid_refresh(
            browser_refresh(client)
        )


# Browser logout tests

class TestBrowserLogout:

    def test_successful_logout(
        self,
        client,
        authenticated_account
    ):

        response = browser_logout(client)

        assert response.status_code == 204
        assert response.content == b""

        assert_no_cache(response)

    def test_logout_clears_cookie(
        self,
        client,
        authenticated_account
    ):

        response = browser_logout(client)

        cookie = read_response_cookie(response)

        assert cookie["max-age"] == "0"
        assert cookie["path"] == COOKIE_PATH
        assert cookie["httponly"]
        assert cookie["samesite"] == "strict"

        assert client.cookies.get(COOKIE_NAME) is None

    def test_logout_revokes_session(
        self,
        client,
        db_session,
        authenticated_account
    ):

        _, _, _, token = authenticated_account

        response = browser_logout(client)

        assert response.status_code == 204

        session = get_refresh_session(
            db_session,
            token
        )

        assert session.revoked_at is not None

    def test_logout_revokes_entire_family(
        self,
        client,
        db_session,
        authenticated_account
    ):

        _, _, _, original_token = authenticated_account

        refresh_response = browser_refresh(client)

        assert refresh_response.status_code == 200

        replacement_token = (
            read_response_cookie(refresh_response).value
        )

        response = browser_logout(client)

        assert response.status_code == 204

        for token in (
            original_token,
            replacement_token
        ):

            session = get_refresh_session(
                db_session,
                token
            )

            assert session.revoked_at is not None

    def test_logged_out_token_cannot_refresh(
        self,
        client,
        authenticated_account
    ):

        _, _, _, token = authenticated_account

        assert browser_logout(client).status_code == 204

        replace_client_cookie(client, token)

        assert_invalid_refresh(
            browser_refresh(client)
        )

    def test_repeated_logout_is_idempotent(
        self,
        client,
        authenticated_account
    ):

        assert browser_logout(client).status_code == 204

        assert browser_logout(client).status_code == 204

    def test_logout_without_cookie(self, client):

        response = browser_logout(client)

        assert response.status_code == 204

        assert read_response_cookie(response)["max-age"] == "0"

    def test_logout_with_unknown_cookie(self, client):

        replace_client_cookie(
            client,
            generate_refresh_token()
        )

        assert browser_logout(client).status_code == 204

    def test_logout_with_malformed_cookie(self, client):

        replace_client_cookie(
            client,
            "invalid-token"
        )

        assert browser_logout(client).status_code == 204

    def test_access_token_remains_valid_after_logout(
        self,
        client,
        authenticated_account
    ):

        _, user, tokens, _ = authenticated_account

        assert browser_logout(client).status_code == 204

        response = client.get(
            f"{AUTH_PREFIX}/me",
            headers={
                "Authorization":
                    f"Bearer {tokens['access_token']}"
            }
        )

        assert response.status_code == 200
        assert response.json() == user


# Existing JSON API compatibility

class TestAuthenticationCompatibility:

    def test_existing_login_contract_is_preserved(
        self,
        client,
        registered_account
    ):

        payload, _ = registered_account

        response = client.post(
            f"{AUTH_PREFIX}/login",
            json={
                "email": payload["email"],
                "password": payload["password"]
            }
        )

        assert response.status_code == 200

        assert set(response.json()) == {
            "access_token",
            "refresh_token",
            "token_type",
            "expires_in"
        }

        assert "set-cookie" not in response.headers

    def test_json_refresh_token_is_not_accepted_as_body(
        self,
        client
    ):

        response = client.post(
            f"{BROWSER_PREFIX}/refresh",
            json={
                "refresh_token": generate_refresh_token()
            },
            headers=ORIGIN_HEADERS
        )

        assert_invalid_refresh(response)
