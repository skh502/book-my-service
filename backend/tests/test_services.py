from datetime import UTC, datetime
from decimal import Decimal

import pytest

from app.models import Booking, Service
from tests.conftest import ADMIN_PASSWORD, CUSTOMER_PASSWORD, login_as

API = "/api/v1/services"

VALID = {
    "name": "Home Cleaning",
    "description": "Full home cleaning service",
    "category": "Cleaning",
    "price": 1500.00,
    "duration_minutes": 120,
    "is_active": True,
}


def make_service(db, name="AC Repair", **overrides):
    values = {
        "name": name,
        "description": None,
        "category": "Repair",
        "price": Decimal("500.00"),
        "duration_minutes": 60,
        "is_active": True,
        **overrides,
    }
    service = Service(**values)
    db.add(service)
    db.commit()
    db.refresh(service)
    return service


@pytest.fixture()
def catalog(db):
    """Five services: four active, one inactive, in several categories."""
    return {
        "ac": make_service(
            db,
            "AC Repair",
            description="Fix any air conditioner",
            category="Repair",
            price=Decimal("800.00"),
            duration_minutes=90,
        ),
        "plumb": make_service(
            db,
            "Plumbing",
            category="Repair",
            price=Decimal("300.00"),
            duration_minutes=45,
        ),
        "clean": make_service(
            db,
            "Home Cleaning",
            description="Deep clean for your HOME",
            category="Cleaning",
            price=Decimal("1500.00"),
            duration_minutes=120,
        ),
        "paint": make_service(
            db,
            "Wall Painting",
            category="Painting",
            price=Decimal("2500.00"),
            duration_minutes=240,
        ),
        "old": make_service(
            db,
            "Retired Service",
            category="Legacy",
            price=Decimal("100.00"),
            is_active=False,
        ),
    }


def names(res):
    return [s["name"] for s in res.json()["data"]]


# ---------- Create ----------


def test_admin_creates_service(client, admin_auth):
    res = client.post(API, json=VALID, headers=admin_auth)
    assert res.status_code == 201
    body = res.json()
    assert body["success"] is True
    data = body["data"]
    assert data["id"]
    assert data["name"] == "Home Cleaning"
    assert data["price"] == 1500.0
    assert data["duration_minutes"] == 120
    assert data["is_active"] is True


def test_create_defaults_to_active_and_trims_name(client, admin_auth):
    payload = {k: v for k, v in VALID.items() if k != "is_active"}
    payload["name"] = "  Home Cleaning  "
    res = client.post(API, json=payload, headers=admin_auth)
    assert res.status_code == 201
    assert res.json()["data"]["is_active"] is True
    assert res.json()["data"]["name"] == "Home Cleaning"


def test_customer_cannot_create(client, customer_auth):
    res = client.post(API, json=VALID, headers=customer_auth)
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "FORBIDDEN"


def test_create_without_token(client):
    res = client.post(API, json=VALID)
    assert res.status_code == 401


@pytest.mark.parametrize("price", [0, -5, -0.01])
def test_create_rejects_non_positive_price(client, admin_auth, price):
    res = client.post(API, json={**VALID, "price": price}, headers=admin_auth)
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "VALIDATION_ERROR"


def test_create_rejects_non_positive_duration(client, admin_auth):
    res = client.post(API, json={**VALID, "duration_minutes": 0}, headers=admin_auth)
    assert res.status_code == 422


@pytest.mark.parametrize("field", ["name", "category", "price", "duration_minutes"])
def test_create_missing_required_field(client, admin_auth, field):
    payload = {k: v for k, v in VALID.items() if k != field}
    res = client.post(API, json=payload, headers=admin_auth)
    assert res.status_code == 422


def test_create_rejects_blank_name(client, admin_auth):
    res = client.post(API, json={**VALID, "name": "   "}, headers=admin_auth)
    assert res.status_code == 422


def test_create_duplicate_name_is_case_insensitive(client, admin_auth):
    assert client.post(API, json=VALID, headers=admin_auth).status_code == 201
    res = client.post(API, json={**VALID, "name": "home cleaning"}, headers=admin_auth)
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "SERVICE_ALREADY_EXISTS"


# ---------- List ----------


def test_customer_sees_only_active(client, customer_auth, catalog):
    res = client.get(API)
    assert res.status_code == 200
    assert res.json()["total"] == 4
    assert "Retired Service" not in names(res)


def test_customer_cannot_use_is_active_filter(client, customer_auth, catalog):
    res = client.get(API, params={"is_active": "false"})
    assert res.status_code == 200
    assert res.json()["total"] == 4
    assert all(s["is_active"] for s in res.json()["data"])


def test_admin_sees_all_and_can_filter_status(client, admin_auth, catalog):
    assert client.get(API).json()["total"] == 5
    inactive = client.get(API, params={"is_active": "false"})
    assert names(inactive) == ["Retired Service"]
    active = client.get(API, params={"is_active": "true"})
    assert active.json()["total"] == 4


def test_list_requires_login(client):
    assert client.get(API).status_code == 401


def test_pagination(client, customer_auth, catalog):
    res = client.get(
        API, params={"page": 2, "limit": 3, "sort_by": "name", "sort_order": "asc"}
    )
    body = res.json()
    assert (body["page"], body["limit"], body["total"], body["total_pages"]) == (
        2,
        3,
        4,
        2,
    )
    assert names(res) == ["Wall Painting"]


def test_page_beyond_last_is_empty(client, customer_auth, catalog):
    res = client.get(API, params={"page": 99, "limit": 10})
    assert res.status_code == 200
    assert res.json()["data"] == []
    assert res.json()["total"] == 4


@pytest.mark.parametrize(
    "params", [{"page": 0}, {"limit": 0}, {"limit": 101}, {"page": "x"}]
)
def test_invalid_pagination_params(client, customer_auth, params):
    assert client.get(API, params=params).status_code == 422


def test_search_matches_name_and_description_case_insensitively(
    client, customer_auth, catalog
):
    by_name = client.get(API, params={"search": "plumb"})
    assert names(by_name) == ["Plumbing"]
    by_description = client.get(API, params={"search": "AIR CONDITIONER"})
    assert names(by_description) == ["AC Repair"]
    both = client.get(API, params={"search": "home", "sort_by": "name"})
    assert names(both) == ["Home Cleaning"]


def test_search_treats_wildcards_literally(client, customer_auth, catalog):
    assert client.get(API, params={"search": "%"}).json()["total"] == 0
    assert client.get(API, params={"search": "_"}).json()["total"] == 0


def test_category_filter_is_case_insensitive(client, customer_auth, catalog):
    res = client.get(
        API, params={"category": "repair", "sort_by": "name", "sort_order": "asc"}
    )
    assert names(res) == ["AC Repair", "Plumbing"]


def test_price_range_filter(client, customer_auth, catalog):
    res = client.get(
        API,
        params={
            "min_price": 500,
            "max_price": 1500,
            "sort_by": "price",
            "sort_order": "asc",
        },
    )
    assert names(res) == ["AC Repair", "Home Cleaning"]
    only_min = client.get(API, params={"min_price": 1500})
    assert only_min.json()["total"] == 2


def test_min_price_above_max_price(client, customer_auth):
    res = client.get(API, params={"min_price": 900, "max_price": 100})
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "VALIDATION_ERROR"


def test_sort_by_price(client, customer_auth, catalog):
    asc = client.get(API, params={"sort_by": "price", "sort_order": "asc"})
    assert [s["price"] for s in asc.json()["data"]] == [300, 800, 1500, 2500]
    desc = client.get(API, params={"sort_by": "price", "sort_order": "desc"})
    assert [s["price"] for s in desc.json()["data"]] == [2500, 1500, 800, 300]


def test_sort_by_name_and_duration(client, customer_auth, catalog):
    by_name = client.get(API, params={"sort_by": "name", "sort_order": "asc"})
    assert names(by_name) == ["AC Repair", "Home Cleaning", "Plumbing", "Wall Painting"]
    by_duration = client.get(
        API, params={"sort_by": "duration_minutes", "sort_order": "desc"}
    )
    assert names(by_duration)[0] == "Wall Painting"


def test_default_sort_is_newest_first(client, customer_auth, catalog):
    assert names(client.get(API))[0] == "Wall Painting"


@pytest.mark.parametrize(
    "params",
    [
        {"sort_by": "password"},
        {"sort_by": "id; DROP TABLE services"},
        {"sort_order": "sideways"},
    ],
)
def test_invalid_sort_is_rejected(client, customer_auth, params):
    assert client.get(API, params=params).status_code == 422


def test_categories_for_customer_exclude_inactive(client, customer_auth, catalog):
    res = client.get(f"{API}/categories")
    assert res.status_code == 200
    assert res.json()["data"] == ["Cleaning", "Painting", "Repair"]


def test_categories_for_admin_include_inactive(client, admin_auth, catalog):
    res = client.get(f"{API}/categories")
    assert res.json()["data"] == ["Cleaning", "Legacy", "Painting", "Repair"]


# ---------- Details ----------


def test_get_active_service(client, customer_auth, catalog):
    res = client.get(f"{API}/{catalog['clean'].id}")
    assert res.status_code == 200
    assert res.json()["data"]["name"] == "Home Cleaning"
    assert res.json()["data"]["price"] == 1500


def test_get_unknown_service(client, customer_auth):
    res = client.get(f"{API}/999999")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "SERVICE_NOT_FOUND"


def test_customer_gets_404_for_inactive_admin_gets_200(
    client, catalog, customer_user, admin_user
):
    url = f"{API}/{catalog['old'].id}"
    login_as(client, customer_user.email, CUSTOMER_PASSWORD)
    res = client.get(url)
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "SERVICE_NOT_FOUND"

    login_as(client, admin_user.email, ADMIN_PASSWORD)
    res = client.get(url)
    assert res.status_code == 200
    assert res.json()["data"]["is_active"] is False


# ---------- Update ----------


def test_admin_updates_price_and_availability(client, admin_auth, catalog):
    service = catalog["ac"]
    res = client.patch(
        f"{API}/{service.id}",
        json={"price": 950.5, "is_active": False},
        headers=admin_auth,
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["price"] == 950.5
    assert data["is_active"] is False
    assert data["name"] == "AC Repair"  # untouched fields stay the same


def test_update_sets_updated_at(client, db, admin_auth, catalog):
    service = catalog["ac"]
    before = service.updated_at
    res = client.patch(
        f"{API}/{service.id}", json={"duration_minutes": 100}, headers=admin_auth
    )
    assert res.status_code == 200
    db.refresh(service)
    assert service.updated_at >= before


def test_update_can_clear_description(client, admin_auth, catalog):
    res = client.patch(
        f"{API}/{catalog['ac'].id}", json={"description": None}, headers=admin_auth
    )
    assert res.status_code == 200
    assert res.json()["data"]["description"] is None


def test_customer_cannot_update(client, customer_auth, catalog):
    res = client.patch(
        f"{API}/{catalog['ac'].id}", json={"price": 1}, headers=customer_auth
    )
    assert res.status_code == 403


def test_update_unknown_service(client, admin_auth):
    res = client.patch(f"{API}/999999", json={"price": 10}, headers=admin_auth)
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "SERVICE_NOT_FOUND"


def test_update_with_empty_body(client, admin_auth, catalog):
    res = client.patch(f"{API}/{catalog['ac'].id}", json={}, headers=admin_auth)
    assert res.status_code == 422


@pytest.mark.parametrize(
    "payload",
    [{"price": 0}, {"duration_minutes": -1}, {"name": ""}, {"category": None}],
)
def test_update_validation(client, admin_auth, catalog, payload):
    res = client.patch(f"{API}/{catalog['ac'].id}", json=payload, headers=admin_auth)
    assert res.status_code == 422


def test_update_to_duplicate_name(client, admin_auth, catalog):
    res = client.patch(
        f"{API}/{catalog['ac'].id}", json={"name": "plumbing"}, headers=admin_auth
    )
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "SERVICE_ALREADY_EXISTS"


def test_update_keeping_own_name_is_allowed(client, admin_auth, catalog):
    res = client.patch(
        f"{API}/{catalog['ac'].id}",
        json={"name": "ac repair", "price": 10},
        headers=admin_auth,
    )
    assert res.status_code == 200
    assert res.json()["data"]["name"] == "ac repair"


# ---------- Delete ----------


def test_default_delete_deactivates(client, db, admin_auth, catalog):
    service = catalog["plumb"]
    res = client.delete(f"{API}/{service.id}", headers=admin_auth)
    assert res.status_code == 200
    assert res.json()["data"]["is_active"] is False
    db.refresh(service)
    assert service.is_active is False

    # Still visible to the admin as an inactive service
    inactive = client.get(API, params={"is_active": "false", "limit": 100})
    assert "Plumbing" in names(inactive)


def test_deactivated_service_disappears_for_customer(
    client, admin_user, customer_user, catalog
):
    headers = login_as(client, admin_user.email, ADMIN_PASSWORD)
    client.delete(f"{API}/{catalog['plumb'].id}", headers=headers)

    login_as(client, customer_user.email, CUSTOMER_PASSWORD)
    assert "Plumbing" not in names(client.get(API))
    assert client.get(f"{API}/{catalog['plumb'].id}").status_code == 404


def test_deleting_inactive_service_still_succeeds(client, admin_auth, catalog):
    res = client.delete(f"{API}/{catalog['old'].id}", headers=admin_auth)
    assert res.status_code == 200
    assert res.json()["data"]["is_active"] is False


def test_permanent_delete_without_bookings(client, db, admin_auth, catalog):
    service_id = catalog["plumb"].id
    res = client.delete(f"{API}/{service_id}?permanent=true", headers=admin_auth)
    assert res.status_code == 200
    assert res.json()["data"] is None
    db.expire_all()
    assert db.get(Service, service_id) is None
    assert client.get(f"{API}/{service_id}").status_code == 404


def test_permanent_delete_with_bookings_conflicts(
    client, db, admin_auth, admin_user, catalog
):
    service = catalog["ac"]
    db.add(
        Booking(
            user_id=admin_user.id,
            service_id=service.id,
            scheduled_at=datetime(2030, 1, 1, 10, 0, tzinfo=UTC),
            address="Pokhari Gau, Kathmandu",
            total_price=service.price,
        )
    )
    db.commit()

    res = client.delete(f"{API}/{service.id}?permanent=true", headers=admin_auth)
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "SERVICE_HAS_BOOKINGS"
    assert "Deactivate" in res.json()["message"]
    assert db.get(Service, service.id) is not None

    # Deactivating still works and keeps the booking history
    res = client.delete(f"{API}/{service.id}", headers=admin_auth)
    assert res.status_code == 200
    assert res.json()["data"]["is_active"] is False


def test_delete_unknown_service(client, admin_auth):
    assert client.delete(f"{API}/999999", headers=admin_auth).status_code == 404
    res = client.delete(f"{API}/999999?permanent=true", headers=admin_auth)
    assert res.status_code == 404


def test_customer_cannot_delete(client, db, customer_auth, catalog):
    service = catalog["ac"]
    res = client.delete(f"{API}/{service.id}", headers=customer_auth)
    assert res.status_code == 403
    res = client.delete(f"{API}/{service.id}?permanent=true", headers=customer_auth)
    assert res.status_code == 403
    db.refresh(service)
    assert service.is_active is True


def test_delete_without_token(client, catalog):
    assert client.delete(f"{API}/{catalog['ac'].id}").status_code == 401


def test_new_category_gets_a_capital_first_letter(client, admin_auth):
    res = client.post(
        API, json={**VALID, "category": "  garden   care "}, headers=admin_auth
    )
    assert res.status_code == 201
    assert res.json()["data"]["category"] == "Garden care"


def test_category_reuses_existing_spelling(client, admin_auth, db):
    make_service(db, "Existing", category="Home Repair")
    res = client.post(
        API,
        json={**VALID, "name": "Another", "category": "home repair"},
        headers=admin_auth,
    )
    assert res.json()["data"]["category"] == "Home Repair"
    res = client.get("/api/v1/services/categories", headers=admin_auth)
    assert res.json()["data"].count("Home Repair") == 1


def test_update_category_is_normalized(client, admin_auth, db):
    service = make_service(db, "Solo", category="Repair")
    res = client.patch(
        f"{API}/{service.id}", json={"category": "plumbing"}, headers=admin_auth
    )
    assert res.json()["data"]["category"] == "Plumbing"


def test_search_matches_category(client, customer_auth, db):
    make_service(db, "Thing One", category="Gardening")
    res = client.get(API, params={"search": "garden"})
    assert names(res) == ["Thing One"]
