import logging
from decimal import Decimal

from sqlalchemy import Select, asc, desc, func, select
from sqlalchemy.orm import Session, contains_eager, joinedload

from app.core.exceptions import NotFoundError
from app.models import Booking, BookingStatus, Service, User, UserRole
from app.schemas.admin import (
    AdminBookingFilters,
    AdminBookingOut,
    BookingStats,
    BookingStatusUpdate,
    DashboardStats,
    ServiceStats,
    UserAdminOut,
    UserFilters,
    UserStats,
)
from app.services import status_rules

logger = logging.getLogger(__name__)

# Whitelists: user input never goes into ORDER BY directly
BOOKING_SORT_COLUMNS = {
    "scheduled_at": Booking.scheduled_at,
    "created_at": Booking.created_at,
    "total_price": Booking.total_price,
    "status": Booking.status,
}
USER_SORT_COLUMNS = {
    "created_at": User.created_at,
    "name": func.lower(User.name),
    "email": func.lower(User.email),
}

RECENT_BOOKINGS = 5


# ---------- Bookings ----------


def _with_customer_and_service(query: Select) -> Select:
    """Load customer and service in the same query, so no query per row."""
    return query.join(Booking.user).options(
        contains_eager(Booking.user), joinedload(Booking.service)
    )


def build_booking_list_query(filters: AdminBookingFilters) -> tuple[Select, Select]:
    """Build the items query and the matching count query for all bookings."""
    conditions = []
    if filters.status is not None:
        conditions.append(Booking.status == filters.status)
    if filters.from_date is not None:
        conditions.append(Booking.scheduled_at >= filters.from_date)
    if filters.to_date is not None:
        conditions.append(Booking.scheduled_at <= filters.to_date)
    if filters.service_id is not None:
        conditions.append(Booking.service_id == filters.service_id)
    if filters.user_id is not None:
        conditions.append(Booking.user_id == filters.user_id)
    if filters.search:
        term = filters.search.strip()
        conditions.append(
            User.name.icontains(term, autoescape=True)
            | User.email.icontains(term, autoescape=True)
        )

    direction = asc if filters.sort_order == "asc" else desc
    items = (
        _with_customer_and_service(select(Booking))
        .where(*conditions)
        .order_by(
            direction(BOOKING_SORT_COLUMNS[filters.sort_by]), direction(Booking.id)
        )
    )
    count = (
        select(func.count()).select_from(Booking).join(Booking.user).where(*conditions)
    )
    return items, count


def list_bookings(
    db: Session, filters: AdminBookingFilters, offset: int, limit: int
) -> tuple[list[Booking], int]:
    items_query, count_query = build_booking_list_query(filters)
    total = db.scalar(count_query) or 0
    items = list(db.scalars(items_query.offset(offset).limit(limit)).unique())
    return items, total


def update_booking_status(
    db: Session, booking_id: int, data: BookingStatusUpdate, admin: User
) -> Booking:
    """Move a booking to a new status. Only `change_status` decides if it is allowed."""
    # Lock the row and read the status as it is right now, so two admins
    # updating the same booking cannot both act on an old status.
    booking = db.scalar(
        select(Booking)
        .where(Booking.id == booking_id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if booking is None:
        db.rollback()
        raise NotFoundError("Booking not found", "BOOKING_NOT_FOUND")

    previous = booking.status
    try:
        status_rules.change_status(
            booking,
            data.status,
            cancellation_reason=(
                data.reason if data.status == BookingStatus.CANCELLED else None
            ),
            actor_id=admin.id,
        )
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(booking)
    logger.info(
        "Booking status changed: id=%s %s -> %s by admin id=%s",
        booking.id,
        previous.value,
        booking.status.value,
        admin.id,
    )
    return booking


# ---------- Users ----------


def list_users(
    db: Session, filters: UserFilters, offset: int, limit: int
) -> tuple[list[UserAdminOut], int]:
    conditions = []
    if filters.search:
        term = filters.search.strip()
        conditions.append(
            User.name.icontains(term, autoescape=True)
            | User.email.icontains(term, autoescape=True)
        )
    if filters.role is not None:
        conditions.append(User.role == filters.role)
    if filters.is_active is not None:
        conditions.append(User.is_active.is_(filters.is_active))

    # One subquery gives every user's booking count, not one query per user
    bookings_count = (
        select(func.count(Booking.id))
        .where(Booking.user_id == User.id)
        .correlate(User)
        .scalar_subquery()
    )
    direction = asc if filters.sort_order == "asc" else desc
    query = (
        select(User, bookings_count)
        .where(*conditions)
        .order_by(direction(USER_SORT_COLUMNS[filters.sort_by]), direction(User.id))
        .offset(offset)
        .limit(limit)
    )
    total = db.scalar(select(func.count()).select_from(User).where(*conditions)) or 0
    items = [
        UserAdminOut(
            id=user.id,
            name=user.name,
            email=user.email,
            role=user.role,
            is_active=user.is_active,
            created_at=user.created_at,
            bookings_count=count,
        )
        for user, count in db.execute(query)
    ]
    return items, total


# ---------- Dashboard ----------


def dashboard_stats(db: Session) -> DashboardStats:
    # Bookings per status, in one grouped query
    counts = dict(
        db.execute(select(Booking.status, func.count()).group_by(Booking.status)).all()
    )
    by_status = {status: counts.get(status, 0) for status in BookingStatus}

    revenue = db.scalar(
        select(func.coalesce(func.sum(Booking.total_price), 0)).where(
            Booking.status == BookingStatus.COMPLETED
        )
    )
    total_services, active_services = db.execute(
        select(
            func.count(Service.id),
            func.count(Service.id).filter(Service.is_active.is_(True)),
        )
    ).one()
    customers = db.scalar(
        select(func.count(User.id)).where(User.role == UserRole.CUSTOMER)
    )
    recent = list(
        db.scalars(
            _with_customer_and_service(select(Booking))
            .order_by(desc(Booking.created_at), desc(Booking.id))
            .limit(RECENT_BOOKINGS)
        ).unique()
    )
    return DashboardStats(
        bookings=BookingStats(total=sum(by_status.values()), by_status=by_status),
        services=ServiceStats(
            total=total_services,
            active=active_services,
            inactive=total_services - active_services,
        ),
        users=UserStats(customers=customers or 0),
        revenue=Decimal(revenue or 0),
        recent_bookings=[AdminBookingOut.model_validate(b) for b in recent],
    )
