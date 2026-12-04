from fastapi import (
    APIRouter,
    HTTPException,
    Response,
    status
)

from app.dependencies import (
    DatabaseSession,
    CurrentUser
)

from app.schemas.auth import (
    RegisterRequest,
    LoginRequest,
    RefreshRequest,
    LogoutRequest,
    UserResponse,
    TokenResponse
)

from app.schemas.common import ErrorResponse

from app.services.auth import (
    register_user,
    login_user,
    refresh_user_tokens,
    logout_user,
    EmailAlreadyRegisteredError,
    InvalidCredentialsError,
    InvalidRefreshTokenError
)


router = APIRouter(
    prefix="/api/v1/auth",
    tags=["Authentication"]
)


# Prevent authentication responses containing
# sensitive information from being cached.

def prevent_caching(response: Response) -> None:

    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"


# User registration

@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
    responses={
        409: {"model": ErrorResponse},
        422: {"model": ErrorResponse}
    }
)
def register(
    request: RegisterRequest,
    db: DatabaseSession,
    response: Response
) -> UserResponse:

    try:

        user = register_user(
            db,
            request
        )

    except EmailAlreadyRegisteredError:

        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email address is already registered."
        ) from None

    prevent_caching(response)

    return UserResponse.model_validate(user)


# User login

@router.post(
    "/login",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse}
    }
)
def login(
    request: LoginRequest,
    db: DatabaseSession,
    response: Response
) -> TokenResponse:

    try:

        tokens = login_user(
            db,
            request
        )

    except InvalidCredentialsError:

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={
                "WWW-Authenticate": "Bearer"
            }
        ) from None

    prevent_caching(response)

    return tokens


# Protected user profile

@router.get(
    "/me",
    response_model=UserResponse,
    status_code=status.HTTP_200_OK,
    responses={
        401: {"model": ErrorResponse}
    }
)
def get_profile(
    current_user: CurrentUser,
    response: Response
) -> UserResponse:

    prevent_caching(response)

    return UserResponse.model_validate(
        current_user
    )


# Refresh token rotation

@router.post(
    "/refresh",
    response_model=TokenResponse,
    status_code=status.HTTP_200_OK,
    responses={
        401: {"model": ErrorResponse},
        422: {"model": ErrorResponse}
    }
)
def refresh(
    request: RefreshRequest,
    db: DatabaseSession,
    response: Response
) -> TokenResponse:

    try:

        tokens = refresh_user_tokens(
            db,
            request
        )

    except InvalidRefreshTokenError:

        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid refresh token.",
            headers={
                "WWW-Authenticate": "Bearer"
            }
        ) from None

    prevent_caching(response)

    return tokens


# User logout

@router.post(
    "/logout",
    status_code=status.HTTP_204_NO_CONTENT,
    response_class=Response,
    responses={
        422: {"model": ErrorResponse}
    }
)
def logout(
    request: LogoutRequest,
    db: DatabaseSession
) -> Response:

    logout_user(
        db,
        request
    )

    response = Response(
        status_code=status.HTTP_204_NO_CONTENT
    )

    prevent_caching(response)

    return response