import logging
from datetime import UTC, datetime, timedelta

from sqlalchemy import Select, asc, desc, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.core.config import settings
from app.core.exceptions import AppError, ConflictError, NotFoundError
from app.models import Booking, BookingStatus, Service, User, UserRole
from app.schemas.booking import BookingCancel, BookingCreate, BookingFilters
from app.services import status_rules

logger = logging.getLogger(__name__)

# Whitelist: user input never goes into ORDER BY directly
SORT_COLUMNS = {
    "scheduled_at": Booking.scheduled_at,
    "created_at": Booking.created_at,
    "total_price": Booking.total_price,
}

CANCELLABLE_STATUSES = (BookingStatus.PENDING, BookingStatus.CONFIRMED)


def _slot_taken_error() -> ConflictError:
    return ConflictError(
        "This time slot is already booked. Please choose another time.",
        "SLOT_ALREADY_BOOKED",
    )


def _not_found() -> NotFoundError:
    return NotFoundError("Booking not found", "BOOKING_NOT_FOUND")


def create_booking(db: Session, data: BookingCreate, customer: User) -> Booking:
    start = data.scheduled_at.astimezone(UTC)
    if start <= datetime.now(UTC):
        raise AppError(
            422, "Booking time must be in the future", "BOOKING_TIME_IN_PAST"
        )

    # Lock the service row first: concurrent requests for the same service queue
    # up here, so the second one sees the first one's booking in the check below.
    service = db.scalar(
        select(Service).where(Service.id == data.service_id).with_for_update()
    )
    if service is None or not service.is_active:
        db.rollback()
        raise NotFoundError("Service not found", "SERVICE_NOT_FOUND")

    # A booking occupies [scheduled_at, scheduled_at + duration). Two bookings
    # clash when each one starts before the other ends.
    duration = timedelta(minutes=service.duration_minutes)
    clash = db.scalar(
        select(Booking.id)
        .where(
            Booking.service_id == service.id,
            Booking.status.in_(status_rules.ACTIVE_STATUSES),
            Booking.scheduled_at < start + duration,
            Booking.scheduled_at + duration > start,
        )
        .limit(1)
    )
    if clash is not None:
        db.rollback()
        logger.warning(
            "Booking rejected, slot taken: service id=%s user id=%s",
            service.id,
            customer.id,
        )
        raise _slot_taken_error()

    booking = Booking(
        user_id=customer.id,
        service_id=service.id,
        scheduled_at=start,
        status=BookingStatus.PENDING,
        address=data.address,
        contact_phone=data.contact_phone,
        notes=data.notes,
        # Snapshot: later price changes do not touch this booking
        total_price=service.price,
    )
    db.add(booking)
    try:
        db.commit()
    except IntegrityError:
        # The unique index caught a clash the check missed
        db.rollback()
        logger.warning(
            "Booking rejected by unique index: service id=%s user id=%s",
            service.id,
            customer.id,
        )
        raise _slot_taken_error()
    db.refresh(booking)
    logger.info(
        "Booking created: id=%s service id=%s user id=%s",
        booking.id,
        service.id,
        customer.id,
    )
    return booking


def build_my_bookings_query(
    filters: BookingFilters, user_id: int
) -> tuple[Select, Select]:
    """Build the items query and the matching count query for one customer."""
    conditions = [Booking.user_id == user_id]
    if filters.status is not None:
        conditions.append(Booking.status == filters.status)
    if filters.from_date is not None:
        conditions.append(Booking.scheduled_at >= filters.from_date)
    if filters.to_date is not None:
        conditions.append(Booking.scheduled_at <= filters.to_date)

    direction = asc if filters.sort_order == "asc" else desc
    items = (
        select(Booking)
        .options(joinedload(Booking.service))  # no query per booking
        .where(*conditions)
        .order_by(direction(SORT_COLUMNS[filters.sort_by]), direction(Booking.id))
    )
    count = select(func.count()).select_from(Booking).where(*conditions)
    return items, count


def list_my_bookings(
    db: Session, filters: BookingFilters, customer: User, offset: int, limit: int
) -> tuple[list[Booking], int]:
    items_query, count_query = build_my_bookings_query(filters, customer.id)
    total = db.scalar(count_query) or 0
    items = list(db.scalars(items_query.offset(offset).limit(limit)))
    return items, total


def get_booking(db: Session, booking_id: int, user: User) -> Booking:
    booking = db.scalar(
        select(Booking)
        .options(joinedload(Booking.service))
        .where(Booking.id == booking_id)
    )
    # Someone else's booking looks the same as a missing one
    if booking is None or (user.role != UserRole.ADMIN and booking.user_id != user.id):
        raise _not_found()
    return booking


def cancel_booking(
    db: Session, booking_id: int, data: BookingCancel | None, customer: User
) -> Booking:
    booking = get_booking(db, booking_id, customer)

    if booking.status not in CANCELLABLE_STATUSES:
        logger.warning(
            "Cancel rejected, not cancellable: booking id=%s status=%s user id=%s",
            booking.id,
            booking.status.value,
            customer.id,
        )
        raise ConflictError(
            f"A {booking.status.value} booking cannot be cancelled",
            "BOOKING_NOT_CANCELLABLE",
        )

    cutoff = timedelta(hours=settings.BOOKING_CANCEL_CUTOFF_HOURS)
    if booking.scheduled_at - cutoff < datetime.now(UTC):
        logger.warning(
            "Cancel rejected, window closed: booking id=%s user id=%s",
            booking.id,
            customer.id,
        )
        raise ConflictError(
            "Bookings cannot be cancelled less than "
            f"{settings.BOOKING_CANCEL_CUTOFF_HOURS} hours before they start",
            "CANCELLATION_WINDOW_CLOSED",
        )

    status_rules.change_status(
        booking,
        BookingStatus.CANCELLED,
        cancellation_reason=data.reason if data else None,
        actor_id=customer.id,
    )
    db.commit()
    db.refresh(booking)
    logger.info("Booking cancelled: id=%s user id=%s", booking.id, customer.id)
    return booking
