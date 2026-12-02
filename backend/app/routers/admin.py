from datetime import datetime

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_current_admin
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
from app.routers.bookings import as_utc
from app.schemas.admin import (
    AdminBookingFilters,
    AdminBookingOut,
    AdminBookingSortBy,
    BookingStatusUpdate,
    DashboardStats,
    UserAdminOut,
    UserFilters,
    UserSortBy,
)
from app.schemas.booking import SortOrder
from app.services import admin as admin_logic
from app.services import booking as booking_logic

# The admin check sits on the router, so no admin route can be added without it
router = APIRouter(
    prefix="/admin",
    tags=["Admin"],
    dependencies=[Depends(get_current_admin)],
    responses=ERROR_RESPONSES,
)


def get_booking_filters(
    status: BookingStatus | None = None,
    from_date: datetime | None = Query(
        None, description="Only bookings scheduled at or after this time"
    ),
    to_date: datetime | None = Query(
        None, description="Only bookings scheduled at or before this time"
    ),
    service_id: int | None = None,
    user_id: int | None = None,
    search: str | None = Query(
        None, max_length=100, description="Customer name or email"
    ),
    sort_by: AdminBookingSortBy = "created_at",
    sort_order: SortOrder = "desc",
) -> AdminBookingFilters:
    from_date, to_date = as_utc(from_date), as_utc(to_date)
    if from_date is not None and to_date is not None and from_date > to_date:
        raise AppError(
            422,
            "Validation failed",
            "VALIDATION_ERROR",
            [{"field": "from_date", "message": "must not be after to_date"}],
        )
    return AdminBookingFilters(
        status=status,
        from_date=from_date,
        to_date=to_date,
        service_id=service_id,
        user_id=user_id,
        search=search,
        sort_by=sort_by,
        sort_order=sort_order,
    )


def get_user_filters(
    search: str | None = Query(None, max_length=100, description="Name or email"),
    role: UserRole | None = None,
    is_active: bool | None = None,
    sort_by: UserSortBy = "created_at",
    sort_order: SortOrder = "desc",
) -> UserFilters:
    return UserFilters(
        search=search,
        role=role,
        is_active=is_active,
        sort_by=sort_by,
        sort_order=sort_order,
    )


@router.get("/bookings", response_model=PaginatedResponse[AdminBookingOut])
def list_bookings(
    pagination: PaginationParams = Depends(),
    filters: AdminBookingFilters = Depends(get_booking_filters),
    db: Session = Depends(get_db),
):
    """All bookings from all customers, with customer and service info."""
    items, total = admin_logic.list_bookings(
        db, filters, pagination.offset, pagination.limit
    )
    return paginated_response(
        [AdminBookingOut.model_validate(b) for b in items],
        pagination.page,
        pagination.limit,
        total,
        "Bookings fetched successfully",
    )


@router.get("/bookings/{booking_id}", response_model=ApiResponse[AdminBookingOut])
def get_booking(
    booking_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """Any booking, with the customer's details."""
    booking = booking_logic.get_booking(db, booking_id, admin)
    return success_response(
        AdminBookingOut.model_validate(booking), "Booking fetched successfully"
    )


@router.patch(
    "/bookings/{booking_id}/status", response_model=ApiResponse[AdminBookingOut]
)
def update_booking_status(
    booking_id: int,
    data: BookingStatusUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """Move a booking along its lifecycle. Invalid changes are `409`."""
    booking = admin_logic.update_booking_status(db, booking_id, data, admin)
    return success_response(
        AdminBookingOut.model_validate(booking), "Booking status updated successfully"
    )


@router.get("/users", response_model=PaginatedResponse[UserAdminOut])
def list_users(
    pagination: PaginationParams = Depends(),
    filters: UserFilters = Depends(get_user_filters),
    db: Session = Depends(get_db),
):
    """All users, read only. Never includes password hashes."""
    items, total = admin_logic.list_users(
        db, filters, pagination.offset, pagination.limit
    )
    return paginated_response(
        items,
        pagination.page,
        pagination.limit,
        total,
        "Users fetched successfully",
    )


@router.get("/dashboard", response_model=ApiResponse[DashboardStats])
def dashboard(db: Session = Depends(get_db)):
    """Totals, revenue from completed bookings and the latest bookings."""
    return success_response(
        admin_logic.dashboard_stats(db), "Dashboard fetched successfully"
    )
