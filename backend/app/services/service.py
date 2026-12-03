import logging

from sqlalchemy import Select, asc, desc, func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.core.exceptions import ConflictError, NotFoundError
from app.models import Booking, Service, User, UserRole
from app.schemas.service import ServiceCreate, ServiceFilters, ServiceUpdate

logger = logging.getLogger(__name__)

# Whitelist: user input never goes into ORDER BY directly
SORT_COLUMNS = {
    "name": func.lower(Service.name),
    "price": Service.price,
    "duration_minutes": Service.duration_minutes,
    "created_at": Service.created_at,
}


def _escape_like(value: str) -> str:
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


def build_list_query(filters: ServiceFilters, is_admin: bool) -> tuple[Select, Select]:
    """Build the filtered items query and the matching count query.

    Kept in one place so a cache can wrap it later.
    """
    conditions = []
    if not is_admin:
        conditions.append(Service.is_active.is_(True))
    elif filters.is_active is not None:
        conditions.append(Service.is_active.is_(filters.is_active))

    if filters.search:
        pattern = f"%{_escape_like(filters.search.strip())}%"
        conditions.append(
            Service.name.ilike(pattern, escape="\\")
            | Service.description.ilike(pattern, escape="\\")
            | Service.category.ilike(pattern, escape="\\")
        )
    if filters.category:
        conditions.append(
            func.lower(Service.category) == " ".join(filters.category.split()).lower()
        )
    if filters.min_price is not None:
        conditions.append(Service.price >= filters.min_price)
    if filters.max_price is not None:
        conditions.append(Service.price <= filters.max_price)

    direction = asc if filters.sort_order == "asc" else desc
    # id as a tie-breaker keeps pages stable
    items = (
        select(Service)
        .where(*conditions)
        .order_by(direction(SORT_COLUMNS[filters.sort_by]), direction(Service.id))
    )
    count = select(func.count()).select_from(Service).where(*conditions)
    return items, count


def list_services(
    db: Session, filters: ServiceFilters, user: User, offset: int, limit: int
) -> tuple[list[Service], int]:
    items_query, count_query = build_list_query(filters, user.role == UserRole.ADMIN)
    total = db.scalar(count_query) or 0
    items = list(db.scalars(items_query.offset(offset).limit(limit)))
    return items, total


def list_categories(db: Session, user: User) -> list[str]:
    query = select(Service.category).distinct().order_by(Service.category)
    if user.role != UserRole.ADMIN:
        query = query.where(Service.is_active.is_(True))
    return list(db.scalars(query))


def _get_or_404(db: Session, service_id: int) -> Service:
    service = db.get(Service, service_id)
    if service is None:
        raise NotFoundError("Service not found", "SERVICE_NOT_FOUND")
    return service


def get_service(db: Session, service_id: int, user: User) -> Service:
    service = _get_or_404(db, service_id)
    # Customers must not learn that an inactive service exists
    if not service.is_active and user.role != UserRole.ADMIN:
        raise NotFoundError("Service not found", "SERVICE_NOT_FOUND")
    return service


def _clean_category(db: Session, category: str, exclude_id: int | None = None) -> str:
    """One spelling per category, whatever case the admin typed.

    Reuses the spelling already stored (matched ignoring case), otherwise
    capitalises the first letter.
    """
    category = " ".join(category.split())
    query = select(Service.category).where(
        func.lower(Service.category) == category.lower()
    )
    if exclude_id is not None:
        # Renaming the only service of a category must be able to change its case
        query = query.where(Service.id != exclude_id)
    existing = db.scalar(query.order_by(Service.id).limit(1))
    return existing or category[:1].upper() + category[1:]


def _name_taken(db: Session, name: str, exclude_id: int | None = None) -> bool:
    query = select(Service.id).where(func.lower(Service.name) == name.lower())
    if exclude_id is not None:
        query = query.where(Service.id != exclude_id)
    return db.scalar(query.limit(1)) is not None


def _duplicate_error() -> ConflictError:
    return ConflictError(
        "A service with this name already exists", "SERVICE_ALREADY_EXISTS"
    )


def _commit(db: Session) -> None:
    try:
        db.commit()
    except IntegrityError:
        # Lost a race with another request that used the same name
        db.rollback()
        raise _duplicate_error()


def create_service(db: Session, data: ServiceCreate, admin: User) -> Service:
    if _name_taken(db, data.name):
        raise _duplicate_error()
    values = data.model_dump()
    values["category"] = _clean_category(db, values["category"])
    service = Service(**values)
    db.add(service)
    _commit(db)
    db.refresh(service)
    logger.info("Service created: id=%s by admin id=%s", service.id, admin.id)
    return service


def update_service(
    db: Session, service_id: int, data: ServiceUpdate, admin: User
) -> Service:
    service = _get_or_404(db, service_id)
    changes = data.model_dump(exclude_unset=True)
    if "name" in changes and _name_taken(db, changes["name"], service.id):
        raise _duplicate_error()
    if "category" in changes:
        changes["category"] = _clean_category(db, changes["category"], service.id)
    for field, value in changes.items():
        setattr(service, field, value)
    service.updated_at = func.now()
    _commit(db)
    db.refresh(service)
    logger.info(
        "Service updated: id=%s fields=%s by admin id=%s",
        service.id,
        sorted(changes),
        admin.id,
    )
    return service


def deactivate_service(db: Session, service_id: int, admin: User) -> Service:
    """Soft delete. Safe to repeat: an inactive service stays inactive."""
    service = _get_or_404(db, service_id)
    if service.is_active:
        service.is_active = False
        service.updated_at = func.now()
        db.commit()
        db.refresh(service)
    logger.info("Service deactivated: id=%s by admin id=%s", service.id, admin.id)
    return service


def delete_service_permanently(db: Session, service_id: int, admin: User) -> None:
    service = _get_or_404(db, service_id)
    has_bookings = db.scalar(
        select(Booking.id).where(Booking.service_id == service.id).limit(1)
    )
    if has_bookings is not None:
        logger.warning(
            "Permanent delete rejected: service id=%s has bookings", service.id
        )
        raise ConflictError(
            "This service has bookings and cannot be deleted permanently. "
            "Deactivate it instead.",
            "SERVICE_HAS_BOOKINGS",
        )
    db.delete(service)
    try:
        db.commit()
    except IntegrityError:
        # A booking was created between the check and the delete
        db.rollback()
        raise ConflictError(
            "This service has bookings and cannot be deleted permanently. "
            "Deactivate it instead.",
            "SERVICE_HAS_BOOKINGS",
        )
    logger.info("Service deleted: id=%s by admin id=%s", service_id, admin.id)
