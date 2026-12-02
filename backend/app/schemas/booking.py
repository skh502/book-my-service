import re
from datetime import datetime
from typing import Annotated, Literal

from pydantic import (
    AwareDatetime,
    BaseModel,
    ConfigDict,
    Field,
    field_validator,
)

from app.models.enums import BookingStatus
from app.schemas.service import PriceOut

BookingSortBy = Literal["scheduled_at", "created_at", "total_price"]
SortOrder = Literal["asc", "desc"]

# Digits with an optional leading +, spaces, dashes and brackets: 7 to 15 digits
PHONE_CHARS = re.compile(r"\+?[\d\s\-()]+")


def _blank_to_none(value: str | None) -> str | None:
    if value is None:
        return None
    value = value.strip()
    return value or None


class BookingCreate(BaseModel):
    """What a customer may send. Status, user and price are never read from here."""

    service_id: int
    # Must carry a timezone (naive values are rejected with 422)
    scheduled_at: AwareDatetime
    address: str = Field(max_length=255)
    contact_phone: str | None = Field(default=None, max_length=20)
    notes: str | None = Field(default=None, max_length=1000)

    @field_validator("address")
    @classmethod
    def address_not_blank(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("must not be blank")
        return value

    @field_validator("contact_phone")
    @classmethod
    def phone_format(cls, value: str | None) -> str | None:
        value = _blank_to_none(value)
        if value is None:
            return None
        digits = re.sub(r"\D", "", value)
        if not PHONE_CHARS.fullmatch(value) or not 7 <= len(digits) <= 15:
            raise ValueError("must be a valid phone number")
        return value

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: str | None) -> str | None:
        return _blank_to_none(value)


class BookingCancel(BaseModel):
    reason: str | None = Field(default=None, max_length=255)

    @field_validator("reason")
    @classmethod
    def clean_reason(cls, value: str | None) -> str | None:
        return _blank_to_none(value)


class BookingServiceOut(BaseModel):
    """The short service object nested in a booking."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    category: str
    price: PriceOut
    duration_minutes: int


class BookingOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    service_id: int
    service: BookingServiceOut
    scheduled_at: datetime
    status: BookingStatus
    address: str
    contact_phone: str | None
    notes: str | None
    total_price: PriceOut
    cancelled_at: datetime | None
    cancellation_reason: str | None
    created_at: datetime
    updated_at: datetime


class BookingFilters(BaseModel):
    """Validated list filters (built from query params in the router)."""

    status: BookingStatus | None = None
    from_date: Annotated[datetime | None, Field(description="Inclusive")] = None
    to_date: Annotated[datetime | None, Field(description="Inclusive")] = None
    sort_by: BookingSortBy = "created_at"
    sort_order: SortOrder = "desc"
