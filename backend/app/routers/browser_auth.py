
from fastapi import (
    APIRouter,
    Depends,
    Request,
    Response,
    status
)

from fastapi.responses import JSONResponse

from app.dependencies import DatabaseSession

from app.core.browser_security import (
    validate_browser_origin,
    set_refresh_cookie,
    get_refresh_cookie,
    clear_refresh_cookie
)

from app.schemas.auth import (
    LoginRequest,
    BrowserTokenResponse
)

from app.schemas.common import ErrorResponse

from app.services.auth import (
    login_user,
    refresh_user_tokens,
    logout_user,
    InvalidCredentialsError,
    InvalidRefreshTokenError
)

from app.services.browser_auth import (
    get_remaining_session_lifetime,
    build_browser_token_response,
    parse_refresh_cookie,
    parse_logout_cookie
)


router = APIRouter(
    prefix="/api/v1/auth/browser",
    tags=["Browser Authentication"],
    dependencies=[
        Depends(validate_browser_origin)
    ]
)


def prevent_caching(response: Response) -> None:
    """Prevent caching of browser authentication responses."""

    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


def authentication_error(
    detail: str,
    clear_cookie: bool = False
) -> JSONResponse:
    """Return a sanitized authentication error."""

    response = JSONResponse(
        status_code=status.HTTP_401_UNAUTHORIZED,
        content={"detail": detail},
        headers={
            "WWW-Authenticate": "Bearer"
        }
    )

    prevent_caching(response)

    if clear_cookie:
        clear_refresh_cookie(response)

    return response


# Browser login

@router.post(
    "/login",
    response_model=BrowserTokenResponse,
    status_code=status.HTTP_200_OK,
    responses={
        401: {"model": ErrorResponse},
        403: {"model": ErrorResponse},
        422: {"model": ErrorResponse}
    }
)
def browser_login(
    request: LoginRequest,
    db: DatabaseSession,
    response: Response
) -> BrowserTokenResponse | JSONResponse:

    try:
        tokens = login_user(
            db,
            request
        )

    except InvalidCredentialsError:
        return authentication_error(
            "Invalid email or password."
        )

    try:
        remaining_lifetime = get_remaining_session_lifetime(
            db,
            tokens.refresh_token
        )

    except InvalidRefreshTokenError:
        return authentication_error(
            "Invalid refresh session.",
            clear_cookie=True
        )

    browser_response = build_browser_token_response(
        tokens
    )

    set_refresh_cookie(
        response,
        tokens.refresh_token,
        remaining_lifetime
    )

    prevent_caching(response)

    return browser_response


# Browser refresh token rotation

@router.post(
    "/refresh",
    response_model=BrowserTokenResponse,
    status_code=status.HTTP_200_OK,
    responses={
        401: {"model": ErrorResponse},
        403: {"model": ErrorResponse}
    }
)
def browser_refresh(
    request: Request,
    db: DatabaseSession,
    response: Response
) -> BrowserTokenResponse | JSONResponse:

    try:
        refresh_request = parse_refresh_cookie(
            get_refresh_cookie(request)
        )

        tokens = refresh_user_tokens(
            db,
            refresh_request
        )

        remaining_lifetime = get_remaining_session_lifetime(
            db,
            tokens.refresh_token
        )

    except InvalidRefreshTokenError:
        return authentication_error(
            "Invalid refresh token.",
            clear_cookie=True
        )

    browser_response = build_browser_token_response(
        tokens
    )

    set_refresh_cookie(
        response,
        tokens.refresh_token,
        remaining_lifetime
    )

    prevent_caching(response)

    return browser_response


# Browser logout

@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses={
        403: {"model": ErrorResponse}
    }
)
def browser_logout(
    request: Request,
    db: DatabaseSession
) -> Response:

    logout_request = parse_logout_cookie(
        get_refresh_cookie(request)
    )

    if logout_request is not None:
        logout_user(
            db,
            logout_request
        )

    response = Response(
        status_code=status.HTTP_204_NO_CONTENT
    )

    clear_refresh_cookie(response)

    prevent_caching(response)

    return response
