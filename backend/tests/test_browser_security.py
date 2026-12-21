
from http.cookies import SimpleCookie

import pytest

from fastapi import HTTPException, Request, Response
from pydantic import ValidationError

from app.config import Settings

from app.core import browser_security

from app.core.browser_security import (
    BROWSER_COOKIE_PATH,
    validate_browser_origin,
    set_refresh_cookie,
    get_refresh_cookie,
    clear_refresh_cookie
)


TRUSTED_ORIGIN = "http://127.0.0.1:5173"
COOKIE_NAME = "automl_refresh_token"
TEST_TOKEN = "a" * 43


@pytest.fixture(autouse=True)
def configure_browser_settings(monkeypatch):

    settings = Settings(
        environment="testing",
        browser_origin=TRUSTED_ORIGIN
    )

    monkeypatch.setattr(
        browser_security,
        "get_settings",
        lambda: settings
    )

    return settings


def make_request(headers=None):

    return Request({
        "type": "http",
        "method": "POST",
        "path": "/api/v1/auth/browser/refresh",
        "headers": headers or []
    })


def read_cookie(response):

    cookies = SimpleCookie()

    cookies.load(
        response.headers["set-cookie"]
    )

    return cookies[COOKIE_NAME]


class TestBrowserOriginValidation:

    def test_accepts_trusted_origin(self):

        request = make_request([
            (b"origin", TRUSTED_ORIGIN.encode())
        ])

        assert validate_browser_origin(request) is None

    @pytest.mark.parametrize(
        "origin",
        [
            "https://malicious.example",
            "http://localhost:5173",
            "http://127.0.0.1:3000",
            "http://127.0.0.1:5174",
            "https://127.0.0.1:5173",
            "http://127.0.0.1:5173/",
            "null",
            "",
            "http://127.0.0.1:5173.evil.example"
        ]
    )
    def test_rejects_untrusted_origins(self, origin):

        request = make_request([
            (b"origin", origin.encode())
        ])

        with pytest.raises(HTTPException) as exc:

            validate_browser_origin(request)

        assert exc.value.status_code == 403

        assert exc.value.detail == (
            "Untrusted request origin."
        )

    def test_rejects_missing_origin(self):

        with pytest.raises(HTTPException) as exc:

            validate_browser_origin(make_request())

        assert exc.value.status_code == 403

    def test_rejects_duplicate_origins(self):

        request = make_request([
            (b"origin", TRUSTED_ORIGIN.encode()),
            (b"origin", TRUSTED_ORIGIN.encode())
        ])

        with pytest.raises(HTTPException) as exc:

            validate_browser_origin(request)

        assert exc.value.status_code == 403

    def test_origin_error_prevents_caching(self):

        with pytest.raises(HTTPException) as exc:

            validate_browser_origin(make_request())

        assert exc.value.headers["Cache-Control"] == (
            "no-store"
        )


class TestRefreshCookie:

    def test_sets_correct_cookie_name_and_value(self):

        response = Response()

        set_refresh_cookie(
            response,
            TEST_TOKEN,
            3600
        )

        cookie = read_cookie(response)

        assert cookie.key == COOKIE_NAME
        assert cookie.value == TEST_TOKEN

    def test_cookie_is_http_only(self):

        response = Response()

        set_refresh_cookie(response, TEST_TOKEN, 3600)

        assert read_cookie(response)["httponly"]

    def test_cookie_uses_strict_same_site(self):

        response = Response()

        set_refresh_cookie(response, TEST_TOKEN, 3600)

        assert read_cookie(response)["samesite"] == (
            "strict"
        )

    def test_cookie_has_restricted_path(self):

        response = Response()

        set_refresh_cookie(response, TEST_TOKEN, 3600)

        assert read_cookie(response)["path"] == (
            BROWSER_COOKIE_PATH
        )

    def test_cookie_is_host_only(self):

        response = Response()

        set_refresh_cookie(response, TEST_TOKEN, 3600)

        assert read_cookie(response)["domain"] == ""

    @pytest.mark.parametrize(
        "max_age",
        [1, 60, 3600, 604800]
    )
    def test_cookie_preserves_supplied_lifetime(
        self,
        max_age
    ):

        response = Response()

        set_refresh_cookie(
            response,
            TEST_TOKEN,
            max_age
        )

        assert int(
            read_cookie(response)["max-age"]
        ) == max_age

    @pytest.mark.parametrize(
        "max_age",
        [0, -1, -3600]
    )
    def test_rejects_invalid_cookie_lifetime(
        self,
        max_age
    ):

        response = Response()

        with pytest.raises(ValueError):

            set_refresh_cookie(
                response,
                TEST_TOKEN,
                max_age
            )

        assert "set-cookie" not in response.headers

    def test_local_cookie_does_not_require_https(self):

        response = Response()

        set_refresh_cookie(response, TEST_TOKEN, 3600)

        assert not read_cookie(response)["secure"]

    def test_production_cookie_requires_https(
        self,
        monkeypatch
    ):

        settings = Settings(
            environment="production",
            browser_origin="https://workbench.example.com"
        )

        monkeypatch.setattr(
            browser_security,
            "get_settings",
            lambda: settings
        )

        response = Response()

        set_refresh_cookie(response, TEST_TOKEN, 3600)

        assert read_cookie(response)["secure"]

    def test_reads_refresh_cookie(self):

        request = make_request([
            (
                b"cookie",
                f"{COOKIE_NAME}={TEST_TOKEN}".encode()
            )
        ])

        assert get_refresh_cookie(request) == TEST_TOKEN

    def test_missing_cookie_returns_none(self):

        assert get_refresh_cookie(make_request()) is None

    def test_ignores_unrelated_cookie(self):

        request = make_request([
            (b"cookie", b"unrelated=value")
        ])

        assert get_refresh_cookie(request) is None

    def test_cookie_deletion_sets_zero_max_age(self):

        response = Response()

        clear_refresh_cookie(response)

        assert read_cookie(response)["max-age"] == "0"

    def test_cookie_deletion_preserves_path(self):

        response = Response()

        clear_refresh_cookie(response)

        assert read_cookie(response)["path"] == (
            BROWSER_COOKIE_PATH
        )

    def test_cookie_deletion_preserves_security_attributes(
        self
    ):

        response = Response()

        clear_refresh_cookie(response)

        cookie = read_cookie(response)

        assert cookie["httponly"]
        assert cookie["samesite"] == "strict"
        assert cookie["domain"] == ""

    def test_production_cookie_deletion_is_secure(
        self,
        monkeypatch
    ):

        settings = Settings(
            environment="production",
            browser_origin="https://workbench.example.com"
        )

        monkeypatch.setattr(
            browser_security,
            "get_settings",
            lambda: settings
        )

        response = Response()

        clear_refresh_cookie(response)

        assert read_cookie(response)["secure"]


class TestBrowserConfiguration:

    @pytest.mark.parametrize(
        "origin",
        [
            "http://127.0.0.1:5173",
            "http://localhost:5173",
            "https://workbench.example.com"
        ]
    )
    def test_accepts_valid_origins(self, origin):

        settings = Settings(
            environment="testing",
            browser_origin=origin
        )

        assert settings.browser_origin == origin

    @pytest.mark.parametrize(
        "origin",
        [
            "",
            "not-a-url",
            "ftp://example.com",
            "http://",
            "http://example.com/",
            "http://example.com/path",
            "http://example.com?query=value",
            "http://example.com#fragment",
            "http://user@example.com",
            "http://user:password@example.com",
            "http://example.com:invalid",
            "http://example.com:99999",
            "http://example.com:0",
            "http://example .com",
            " http://example.com"
        ]
    )
    def test_rejects_invalid_origins(self, origin):

        with pytest.raises(ValidationError):

            Settings(
                environment="testing",
                browser_origin=origin
            )

    def test_production_rejects_http_origin(self):

        with pytest.raises(
            ValidationError,
            match="Production browser origin must use HTTPS"
        ):

            Settings(
                environment="production",
                browser_origin=TRUSTED_ORIGIN
            )

    def test_production_accepts_https_origin(self):

        settings = Settings(
            environment="production",
            browser_origin="https://workbench.example.com"
        )

        assert settings.browser_cookie_secure is True

    def test_development_allows_local_http(self):

        settings = Settings(
            environment="development",
            browser_origin=TRUSTED_ORIGIN
        )

        assert settings.browser_cookie_secure is False
