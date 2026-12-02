from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.dependencies import get_current_admin, get_current_user
from app.core.exceptions import AppError
from app.core.response import (
    ERROR_RESPONSES,
    ApiResponse,
    PaginatedResponse,
    PaginationParams,
    paginated_response,
    success_response,
)
from app.models import User
from app.schemas.service import (
    ServiceCreate,
    ServiceFilters,
    ServiceOut,
    ServiceUpdate,
    SortBy,
    SortOrder,
)
from app.services import service as service_logic

router = APIRouter(prefix="/services", tags=["Services"], responses=ERROR_RESPONSES)


def get_filters(
    search: str | None = Query(None, max_length=100),
    category: str | None = Query(None, max_length=100),
    min_price: Decimal | None = Query(None, ge=0),
    max_price: Decimal | None = Query(None, ge=0),
    is_active: bool | None = Query(None, description="Admin only"),
    sort_by: SortBy = "created_at",
    sort_order: SortOrder = "desc",
) -> ServiceFilters:
    if min_price is not None and max_price is not None and min_price > max_price:
        raise AppError(
            422,
            "Validation failed",
            "VALIDATION_ERROR",
            [{"field": "min_price", "message": "must not exceed max_price"}],
        )
    return ServiceFilters(
        search=search,
        category=category,
        min_price=min_price,
        max_price=max_price,
        is_active=is_active,
        sort_by=sort_by,
        sort_order=sort_order,
    )


@router.post("", response_model=ApiResponse[ServiceOut], status_code=201)
def create_service(
    data: ServiceCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """Create a service (admin only)."""
    service = service_logic.create_service(db, data, admin)
    return success_response(
        ServiceOut.model_validate(service), "Service created successfully", 201
    )


@router.get("", response_model=PaginatedResponse[ServiceOut])
def list_services(
    pagination: PaginationParams = Depends(),
    filters: ServiceFilters = Depends(get_filters),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """List services. Customers only see active services; admins see all."""
    items, total = service_logic.list_services(
        db, filters, user, pagination.offset, pagination.limit
    )
    return paginated_response(
        [ServiceOut.model_validate(s) for s in items],
        pagination.page,
        pagination.limit,
        total,
        "Services fetched successfully",
    )


# Declared before /{service_id} so "categories" is not read as an id
@router.get("/categories", response_model=ApiResponse[list[str]])
def list_categories(
    db: Session = Depends(get_db), user: User = Depends(get_current_user)
):
    """Distinct categories (of active services, or of all services for admins)."""
    return success_response(
        service_logic.list_categories(db, user), "Categories fetched successfully"
    )


@router.get("/{service_id}", response_model=ApiResponse[ServiceOut])
def get_service(
    service_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    service = service_logic.get_service(db, service_id, user)
    return success_response(
        ServiceOut.model_validate(service), "Service fetched successfully"
    )


@router.patch("/{service_id}", response_model=ApiResponse[ServiceOut])
def update_service(
    service_id: int,
    data: ServiceUpdate,
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """Partially update a service (admin only). At least one field is required."""
    service = service_logic.update_service(db, service_id, data, admin)
    return success_response(
        ServiceOut.model_validate(service), "Service updated successfully"
    )


@router.delete("/{service_id}", response_model=ApiResponse[ServiceOut | None])
def delete_service(
    service_id: int,
    permanent: bool = Query(
        False, description="Delete for good. Fails if the service has bookings."
    ),
    db: Session = Depends(get_db),
    admin: User = Depends(get_current_admin),
):
    """Deactivate a service (default), or delete it permanently (admin only)."""
    if permanent:
        service_logic.delete_service_permanently(db, service_id, admin)
        return success_response(None, "Service deleted permanently")
    service = service_logic.deactivate_service(db, service_id, admin)
    return success_response(
        ServiceOut.model_validate(service), "Service deactivated successfully"
    )
