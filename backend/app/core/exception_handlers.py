from fastapi import Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse


async def validation_exception_handler(
    request: Request,
    exc: RequestValidationError
) -> JSONResponse:
    """Return sanitized request validation errors
    without exposing submitted input values.
    """

    return JSONResponse(
        status_code=(
            status.HTTP_422_UNPROCESSABLE_CONTENT
        ),
        content={
            "detail": "Invalid request data."
        }
    )