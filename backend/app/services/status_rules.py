"""Booking status rules: the one place that decides which changes are allowed.

Every status change, from any endpoint, must go through `change_status`.
Never assign `booking.status` directly.
"""

import logging
from datetime import UTC, datetime

from app.core.exceptions import AppError
from app.models import Booking, BookingStatus

logger = logging.getLogger(__name__)

ALLOWED_TRANSITIONS: dict[BookingStatus, set[BookingStatus]] = {
    BookingStatus.PENDING: {BookingStatus.CONFIRMED, BookingStatus.CANCELLED},
    BookingStatus.CONFIRMED: {BookingStatus.IN_PROGRESS, BookingStatus.CANCELLED},
    BookingStatus.IN_PROGRESS: {BookingStatus.COMPLETED},
    BookingStatus.COMPLETED: set(),
    BookingStatus.CANCELLED: set(),
}

# A booking in one of these statuses holds its time slot
ACTIVE_STATUSES = (
    BookingStatus.PENDING,
    BookingStatus.CONFIRMED,
    BookingStatus.IN_PROGRESS,
)


def change_status(
    booking: Booking,
    new_status: BookingStatus,
    *,
    cancellation_reason: str | None = None,
    actor_id: int | None = None,
) -> Booking:
    """Validate and apply a status change. The caller commits.

    Raises `AppError` (409 INVALID_STATUS_TRANSITION) if the change is not allowed,
    including a change from a status to itself.
    """
    current = booking.status
    if new_status not in ALLOWED_TRANSITIONS[current]:
        logger.warning(
            "Invalid status transition rejected: booking id=%s %s -> %s by user id=%s",
            booking.id,
            current.value,
            new_status.value,
            actor_id,
        )
        raise AppError(
            409,
            f"Cannot change booking from {current.value} to {new_status.value}",
            "INVALID_STATUS_TRANSITION",
        )

    booking.status = new_status
    if new_status == BookingStatus.CANCELLED:
        booking.cancelled_at = datetime.now(UTC)
        booking.cancellation_reason = cancellation_reason
    return booking
