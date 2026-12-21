from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    SecretStr,
    StringConstraints,
    field_validator
)


# Shared request types

NormalizedEmail = Annotated[
    EmailStr,
    Field(max_length=255)
]

RefreshToken = Annotated[
    str,
    StringConstraints(
        min_length=43,
        max_length=43,
        pattern=r"^[A-Za-z0-9_-]{43}$"
    )
]


# Base request schema

class AuthRequest(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        hide_input_in_errors=True
    )


# Registration request

class RegisterRequest(AuthRequest):
    full_name: str = Field(
        min_length=2,
        max_length=100
    )

    email: NormalizedEmail

    password: SecretStr = Field(
        min_length=15,
        max_length=128
    )

    @field_validator("full_name", mode="before")
    @classmethod
    def normalize_full_name(cls, value):
        if isinstance(value, str):
            return value.strip()

        return value

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


# Login request

class LoginRequest(AuthRequest):
    email: NormalizedEmail

    password: SecretStr = Field(
        min_length=1,
        max_length=128
    )

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.lower()


# Refresh request

class RefreshRequest(AuthRequest):
    refresh_token: RefreshToken = Field(
        repr=False
    )


# Logout request

class LogoutRequest(AuthRequest):
    refresh_token: RefreshToken = Field(
        repr=False
    )

# Public user response

class UserResponse(BaseModel):
    model_config = ConfigDict(
        from_attributes=True
    )

    id: UUID
    full_name: str
    email: EmailStr
    is_active: bool
    created_at: datetime
    updated_at: datetime


# Authentication token response

class TokenResponse(BaseModel):
    access_token: str = Field(
        repr=False
    )

    refresh_token: RefreshToken = Field(
        repr=False
    )

    token_type: Literal["bearer"] = "bearer"

    expires_in: int = Field(
        gt=0,
        description="Access token lifetime in seconds"
    )

# Browser authentication response

class BrowserTokenResponse(BaseModel):

    access_token: str = Field(
        min_length=1,
        repr=False
    )

    token_type: Literal["bearer"] = "bearer"

    expires_in: int = Field(
        gt=0,
        description="Access token lifetime in seconds"
    )