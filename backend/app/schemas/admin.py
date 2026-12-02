from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, computed_field, field_validator

from app.models.enums import BookingStatus, UserRole
from app.schemas.booking import BookingOut, SortOrder
from app.schemas.service import PriceOut
from app.services.status_rules import ALLOWED_TRANSITIONS

AdminBookingSortBy = Literal["scheduled_at", "created_at", "total_price", "status"]
UserSortBy = Literal["created_at", "name", "email"]


class CustomerOut(BaseModel):
    """The customer shown on a booking. Never more than these three fields."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    email: str


class AdminBookingOut(BookingOut):
    """A booking plus its customer and the statuses it can move to now."""

    # Read from `booking.user`, written out as `customer`
    customer: CustomerOut = Field(validation_alias="user")

    @computed_field
    @property
    def allowed_next_statuses(self) -> list[BookingStatus]:
        # Taken from the Step 5 rules so the frontend never copies them
        allowed = ALLOWED_TRANSITIONS[self.status]
        return [s for s in BookingStatus if s in allowed]


class BookingStatusUpdate(BaseModel):
    status: BookingStatus
    # Only used when cancelling
    reason: str | None = Field(default=None, max_length=255)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str | None) -> str | None:
        return value.strip() or None if value else None


class AdminBookingFilters(BaseModel):
    """Validated list filters (built from query params in the router)."""

    status: BookingStatus | None = None
    from_date: datetime | None = None
    to_date: datetime | None = None
    service_id: int | None = None
    user_id: int | None = None
    search: str | None = None
    sort_by: AdminBookingSortBy = "created_at"
    sort_order: SortOrder = "desc"


class UserAdminOut(BaseModel):
    """A user as an admin sees them. There is no password field to leak."""

    model_config = ConfigDict(extra="forbid")

    id: int
    name: str
    email: str
    role: UserRole
    is_active: bool
    created_at: datetime
    bookings_count: int


class UserFilters(BaseModel):
    search: str | None = None
    role: UserRole | None = None
    is_active: bool | None = None
    sort_by: UserSortBy = "created_at"
    sort_order: SortOrder = "desc"


class BookingStats(BaseModel):
    total: int
    # Every status is present, with 0 when there are none
    by_status: dict[BookingStatus, int]


class ServiceStats(BaseModel):
    total: int
    active: int
    inactive: int


class UserStats(BaseModel):
    customers: int


class DashboardStats(BaseModel):
    bookings: BookingStats
    services: ServiceStats
    users: UserStats
    # Only COMPLETED bookings, from the stored total_price
    revenue: PriceOut
    recent_bookings: list[AdminBookingOut]
