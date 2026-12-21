
import logging

from fastapi import (
    APIRouter,
    HTTPException,
    Response,
    status,
)

from pydantic import ValidationError
from sqlalchemy.exc import SQLAlchemyError

from app.dependencies import (
    CurrentUser,
    DatabaseSession,
)

from app.schemas.common import ErrorResponse

from app.schemas.dashboard import (
    DashboardSummaryResponse,
)

from app.services import dashboard as dashboard_service


logger = logging.getLogger(__name__)


router = APIRouter(
    prefix="/api/v1/dashboard",
    tags=["Dashboard"],
    responses={
        401: {"model": ErrorResponse},
        500: {"model": ErrorResponse},
    },
)


@router.get(
    "/summary",
    response_model=DashboardSummaryResponse,
    status_code=status.HTTP_200_OK,
    summary="Retrieve authenticated workspace summary",
)
def get_dashboard_summary(
    db: DatabaseSession,
    current_user: CurrentUser,
    response: Response,
) -> DashboardSummaryResponse:
    """Return statistics and recent resources for the current user."""

    try:
        result = dashboard_service.get_dashboard_summary(
            db=db,
            user_id=current_user.id,
        )

    except (
        SQLAlchemyError,
        ValidationError,
    ):
        logger.error("Dashboard summary operation failed.")

        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Dashboard summary could not be retrieved.",
        ) from None

    response.headers["Cache-Control"] = "no-store"
    response.headers["Pragma"] = "no-cache"

    return result
