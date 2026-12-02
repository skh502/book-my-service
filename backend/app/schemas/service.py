from datetime import datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    PlainSerializer,
    field_validator,
    model_validator,
)

# Prices are Decimal in Python and always numbers in JSON (never strings)
Price = Annotated[
    Decimal,
    Field(gt=0, max_digits=10, decimal_places=2),
]
PriceOut = Annotated[
    Decimal, PlainSerializer(float, return_type=float, when_used="json")
]

SortBy = Literal["name", "price", "duration_minutes", "created_at"]
SortOrder = Literal["asc", "desc"]


def _not_blank(value: str) -> str:
    value = value.strip()
    if not value:
        raise ValueError("must not be blank")
    return value


class ServiceCreate(BaseModel):
    name: str = Field(min_length=1, max_length=150)
    description: str | None = None
    category: str = Field(min_length=1, max_length=100)
    price: Price
    duration_minutes: int = Field(gt=0)
    is_active: bool = True

    @field_validator("name", "category")
    @classmethod
    def not_blank(cls, value: str) -> str:
        return _not_blank(value)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return value.strip() or None if value else None


class ServiceUpdate(BaseModel):
    """Partial update: every field is optional, but at least one is required."""

    name: str | None = Field(default=None, min_length=1, max_length=150)
    description: str | None = None
    category: str | None = Field(default=None, min_length=1, max_length=100)
    price: Price | None = None
    duration_minutes: int | None = Field(default=None, gt=0)
    is_active: bool | None = None

    @field_validator("name", "category")
    @classmethod
    def not_blank(cls, value: str | None) -> str | None:
        return None if value is None else _not_blank(value)

    @field_validator("description")
    @classmethod
    def clean_description(cls, value: str | None) -> str | None:
        return value.strip() or None if value else None

    @model_validator(mode="after")
    def check_fields(self):
        if not self.model_fields_set:
            raise ValueError("at least one field must be provided")
        # Only description may be cleared with null; the others are required
        for field in self.model_fields_set - {"description"}:
            if getattr(self, field) is None:
                raise ValueError(f"{field} must not be null")
        return self


class ServiceOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    description: str | None
    category: str
    price: PriceOut
    duration_minutes: int
    is_active: bool
    created_at: datetime
    updated_at: datetime


class ServiceFilters(BaseModel):
    """Validated list filters (built from query params in the router)."""

    search: str | None = None
    category: str | None = None
    min_price: Decimal | None = None
    max_price: Decimal | None = None
    is_active: bool | None = None
    sort_by: SortBy = "created_at"
    sort_order: SortOrder = "desc"
