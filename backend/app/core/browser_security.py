
from fastapi import HTTPException, Request, Response, status

from app.config import get_settings


BROWSER_COOKIE_PATH = "/api/v1/auth/browser"


def validate_browser_origin(request: Request) -> None:
    """Reject browser requests from untrusted origins."""

    settings = get_settings()

    origins = request.headers.getlist("origin")

    if (
        len(origins) != 1
        or origins[0] != settings.browser_origin
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Untrusted request origin.",
            headers={
                "Cache-Control": "no-store"
            }
        )


def set_refresh_cookie(
    response: Response,
    refresh_token: str,
    max_age: int
) -> None:
    """Store a refresh token in an HttpOnly browser cookie."""

    settings = get_settings()

    if max_age <= 0:
        raise ValueError(
            "Cookie lifetime must be positive."
        )

    response.set_cookie(
        key=settings.browser_refresh_cookie_name,
        value=refresh_token,
        max_age=max_age,
        path=BROWSER_COOKIE_PATH,
        secure=settings.browser_cookie_secure,
        httponly=True,
        samesite="strict"
    )


def get_refresh_cookie(
    request: Request
) -> str | None:
    """Retrieve the refresh token from the browser cookie."""

    settings = get_settings()

    return request.cookies.get(
        settings.browser_refresh_cookie_name
    )


def clear_refresh_cookie(
    response: Response
) -> None:
    """Remove the browser refresh token cookie."""

    settings = get_settings()

    response.delete_cookie(
        key=settings.browser_refresh_cookie_name,
        path=BROWSER_COOKIE_PATH,
        secure=settings.browser_cookie_secure,
        httponly=True,
        samesite="strict"
    )
