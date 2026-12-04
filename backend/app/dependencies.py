from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import (
    HTTPBearer,
    HTTPAuthorizationCredentials
)

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.database import get_db
from app.models import User

from app.core.security import (
    decode_access_token,
    InvalidAccessTokenError
)


# Bearer authentication scheme

bearer_scheme = HTTPBearer(
    auto_error=False,
    scheme_name="BearerAuth",
    description="Enter a valid JWT access token."
)


# Reusable dependency types

DatabaseSession = Annotated[
    Session,
    Depends(get_db)
]

BearerCredentials = Annotated[
    HTTPAuthorizationCredentials | None,
    Depends(bearer_scheme)
]


# Standard authentication error

def credentials_exception() -> HTTPException:
    """Return a consistent authentication error."""

    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials.",
        headers={
            "WWW-Authenticate": "Bearer"
        }
    )


# Authenticated user dependency

def get_current_user(
    db: DatabaseSession,
    credentials: BearerCredentials
) -> User:
    """Validate the access token and retrieve
    the corresponding active user.
    """

    # Reject missing or unsupported credentials.

    if (
        credentials is None
        or credentials.scheme.lower() != "bearer"
        or not credentials.credentials
    ):
        raise credentials_exception()

    # Validate the JWT and extract the user ID.

    try:
        user_id = decode_access_token(
            credentials.credentials
        )

    except InvalidAccessTokenError:
        raise credentials_exception() from None

    # Retrieve the current user from the database.

    user = db.execute(
        select(User)
        .where(User.id == user_id)
        .execution_options(populate_existing=True)
    ).scalar_one_or_none()

    # Reject deleted or inactive accounts.

    if user is None or not user.is_active:
        raise credentials_exception()

    return user


# Reusable authenticated user dependency

CurrentUser = Annotated[
    User,
    Depends(get_current_user)
]