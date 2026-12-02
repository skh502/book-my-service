from datetime import UTC, datetime

from fastapi import APIRouter, Body, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_current_user, require_role
from app.core.exceptions import AppError
from app.core.response import (
    ERROR_RESPONSES,
    ApiResponse,
    PaginatedResponse,
    PaginationParams,
    paginated_response,
    success_response,
)
from app.models import BookingStatus, User, UserRole
from app.schemas.booking import (
    BookingCancel,
    BookingCreate,
    BookingFilters,
    BookingOut,
    BookingSortBy,
    SortOrder,
)
from app.services import booking as booking_logic

router = APIRouter(prefix="/bookings", tags=["Bookings"], responses=ERROR_RESPONSES)

require_customer = require_role(UserRole.CUSTOMER)


def as_utc(value: datetime | None) -> datetime | None:
    # A value without a timezone is read as UTC
    if value is not None and value.tzinfo is None:
        return value.replace(tzinfo=UTC)
    return value


def get_filters(
    status: BookingStatus | None = None,
    from_date: datetime | None = Query(
        None, description="Only bookings scheduled at or after this time"
    ),
    to_date: datetime | None = Query(
        None, description="Only bookings scheduled at or before this time"
    ),
    sort_by: BookingSortBy = "created_at",
    sort_order: SortOrder = "desc",
) -> BookingFilters:
    from_date, to_date = as_utc(from_date), as_utc(to_date)
    if from_date is not None and to_date is not None and from_date > to_date:
        raise AppError(
            422,
            "Validation failed",
            "VALIDATION_ERROR",
            [{"field": "from_date", "message": "must not be after to_date"}],
        )
    return BookingFilters(
        status=status,
        from_date=from_date,
        to_date=to_date,
        sort_by=sort_by,
        sort_order=sort_order,
    )


@router.post("", response_model=ApiResponse[BookingOut], status_code=201)
def create_booking(
    data: BookingCreate,
    db: Session = Depends(get_db),
    customer: User = Depends(require_customer),
):
    """Book a service for a future time (customers only). Starts as PENDING."""
    booking = booking_logic.create_booking(db, data, customer)
    return success_response(
        BookingOut.model_validate(booking), "Booking created successfully", 201
    )


# Declared before /{booking_id} so "my" is not read as an id
@router.get("/my", response_model=PaginatedResponse[BookingOut])
def list_my_bookings(
    pagination: PaginationParams = Depends(),
    filters: BookingFilters = Depends(get_filters),
    db: Session = Depends(get_db),
    customer: User = Depends(require_customer),
):
    """The logged-in customer's own bookings."""
    items, total = booking_logic.list_my_bookings(
        db, filters, customer, pagination.offset, pagination.limit
    )
    return paginated_response(
        [BookingOut.model_validate(b) for b in items],
        pagination.page,
        pagination.limit,
        total,
        "Bookings fetched successfully",
    )


@router.get("/{booking_id}", response_model=ApiResponse[BookingOut])
def get_booking(
    booking_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """A booking. Customers only see their own; admins see any."""
    booking = booking_logic.get_booking(db, booking_id, user)
    return success_response(
        BookingOut.model_validate(booking), "Booking fetched successfully"
    )


@router.post("/{booking_id}/cancel", response_model=ApiResponse[BookingOut])
def cancel_booking(
    booking_id: int,
    data: BookingCancel | None = Body(default=None),
    db: Session = Depends(get_db),
    customer: User = Depends(require_customer),
):
    """Cancel your own PENDING or CONFIRMED booking, before the cutoff window."""
    booking = booking_logic.cancel_booking(db, booking_id, data, customer)
    return success_response(
        BookingOut.model_validate(booking), "Booking cancelled successfully"
    )
