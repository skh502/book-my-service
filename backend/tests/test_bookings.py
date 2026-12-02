from datetime import UTC, datetime, timedelta, timezone
from decimal import Decimal
from types import SimpleNamespace

import pytest

from app.core.config import settings
from app.core.exceptions import AppError
from app.core.security import hash_password
from app.models import Booking, BookingStatus, Service, User, UserRole
from app.services.status_rules import ALLOWED_TRANSITIONS, change_status
from tests.conftest import CUSTOMER_PASSWORD, login_as

API = "/api/v1/bookings"


def future(days=5, hour=10, minute=0):
    base = datetime.now(UTC) + timedelta(days=days)
    return base.replace(hour=hour, minute=minute, second=0, microsecond=0)


def payload(service, when=None, **overrides):
    return {
        "service_id": service.id,
        "scheduled_at": (when or future()).isoformat(),
        "address": "Pokhari Gau, Kathmandu",
        "contact_phone": "9800000000",
        "notes": "Please bring cleaning supplies",
        **overrides,
    }


def book(client, headers, service, when):
    """Create a booking through the API and check it worked."""
    res = client.post(API, json=payload(service, when), headers=headers)
    assert res.status_code == 201, res.text
    return res.json()["data"]


def make_service(db, name, **overrides):
    values = {
        "name": name,
        "description": None,
        "category": "Cleaning",
        "price": Decimal("800.00"),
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
def service(db):
    return make_service(db, "Home Cleaning")


@pytest.fixture()
def other_service(db):
    return make_service(db, "AC Repair", category="Repair")


@pytest.fixture()
def inactive_service(db):
    return make_service(db, "Retired Service", is_active=False)


@pytest.fixture()
def other_customer(db):
    user = User(
        name="Other Customer",
        email="other@test.com",
        hashed_password=hash_password(CUSTOMER_PASSWORD),
        role=UserRole.CUSTOMER,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def make_booking(db, user, service, when=None, status=BookingStatus.PENDING, **kw):
    """Insert a booking straight into the test database."""
    booking = Booking(
        user_id=user.id,
        service_id=service.id,
        scheduled_at=when or future(),
        status=status,
        address="Pokhari Gau, Kathmandu",
        total_price=service.price,
        **kw,
    )
    db.add(booking)
    db.commit()
    db.refresh(booking)
    return booking


# ---------- Create ----------


def test_customer_creates_booking(client, customer_auth, customer_user, service):
    res = client.post(API, json=payload(service), headers=customer_auth)
    assert res.status_code == 201
    data = res.json()["data"]
    assert data["status"] == "PENDING"
    assert data["total_price"] == 800.0
    assert data["user_id"] == customer_user.id
    assert data["service"]["name"] == "Home Cleaning"
    assert data["address"] == "Pokhari Gau, Kathmandu"
    assert data["contact_phone"] == "9800000000"
    assert data["cancelled_at"] is None


def test_scheduled_at_with_offset_is_stored_correctly(client, customer_auth, service):
    when = future(days=6, hour=10)
    local = when.astimezone(timezone(timedelta(hours=5, minutes=45)))
    res = client.post(API, json=payload(service, local), headers=customer_auth)
    assert res.status_code == 201
    stored = datetime.fromisoformat(res.json()["data"]["scheduled_at"])
    assert stored == when


def test_admin_cannot_create_booking(client, admin_auth, service):
    res = client.post(API, json=payload(service), headers=admin_auth)
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "FORBIDDEN"


def test_create_without_token(client, service):
    assert client.post(API, json=payload(service)).status_code == 401


def test_create_for_unknown_service(client, customer_auth):
    body = payload(SimpleNamespace(id=999999))
    res = client.post(API, json=body, headers=customer_auth)
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "SERVICE_NOT_FOUND"


def test_create_for_inactive_service(client, customer_auth, inactive_service):
    res = client.post(API, json=payload(inactive_service), headers=customer_auth)
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "SERVICE_NOT_FOUND"


def test_past_time_is_rejected(client, customer_auth, service):
    past = datetime.now(UTC) - timedelta(hours=1)
    res = client.post(API, json=payload(service, past), headers=customer_auth)
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "BOOKING_TIME_IN_PAST"


def test_time_without_timezone_is_rejected(client, customer_auth, service):
    naive = future().replace(tzinfo=None).isoformat()
    body = payload(service, scheduled_at=naive)
    res = client.post(API, json=body, headers=customer_auth)
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.parametrize("missing", ["address", "scheduled_at", "service_id"])
def test_missing_required_field(client, customer_auth, service, missing):
    body = payload(service)
    del body[missing]
    res = client.post(API, json=body, headers=customer_auth)
    assert res.status_code == 422


def test_blank_address_is_rejected(client, customer_auth, service):
    res = client.post(API, json=payload(service, address="   "), headers=customer_auth)
    assert res.status_code == 422


@pytest.mark.parametrize("phone", ["abc", "123", "98000000000000000", "98-76 x"])
def test_bad_phone_is_rejected(client, customer_auth, service, phone):
    res = client.post(
        API, json=payload(service, contact_phone=phone), headers=customer_auth
    )
    assert res.status_code == 422


def test_phone_and_notes_are_optional(client, customer_auth, service):
    body = payload(service)
    del body["contact_phone"], body["notes"]
    res = client.post(API, json=body, headers=customer_auth)
    assert res.status_code == 201
    assert res.json()["data"]["contact_phone"] is None
    assert res.json()["data"]["notes"] is None


def test_notes_too_long_is_rejected(client, customer_auth, service):
    res = client.post(
        API, json=payload(service, notes="x" * 1001), headers=customer_auth
    )
    assert res.status_code == 422


def test_client_cannot_set_status_user_or_price(
    client, customer_auth, customer_user, other_customer, service
):
    body = payload(
        service,
        status="CONFIRMED",
        user_id=other_customer.id,
        total_price=1,
    )
    res = client.post(API, json=body, headers=customer_auth)
    assert res.status_code == 201
    data = res.json()["data"]
    assert data["status"] == "PENDING"
    assert data["user_id"] == customer_user.id
    assert data["total_price"] == 800.0


def test_same_slot_is_rejected(client, customer_auth, service):
    when = future()
    book(client, customer_auth, service, when)
    res = client.post(API, json=payload(service, when), headers=customer_auth)
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "SLOT_ALREADY_BOOKED"


@pytest.mark.parametrize("offset_minutes", [-30, 30, 59])
def test_overlapping_time_is_rejected(client, customer_auth, service, offset_minutes):
    when = future()
    book(client, customer_auth, service, when)
    later = when + timedelta(minutes=offset_minutes)
    res = client.post(API, json=payload(service, later), headers=customer_auth)
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "SLOT_ALREADY_BOOKED"


@pytest.mark.parametrize("offset_minutes", [-60, 60, 120])
def test_back_to_back_bookings_are_allowed(
    client, customer_auth, service, offset_minutes
):
    when = future()
    book(client, customer_auth, service, when)
    other = when + timedelta(minutes=offset_minutes)
    res = client.post(API, json=payload(service, other), headers=customer_auth)
    assert res.status_code == 201


def test_other_customer_hits_the_same_slot(
    client, customer_auth, other_customer, service
):
    when = future()
    book(client, customer_auth, service, when)
    headers = login_as(client, other_customer.email, CUSTOMER_PASSWORD)
    res = client.post(API, json=payload(service, when), headers=headers)
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "SLOT_ALREADY_BOOKED"


def test_same_time_for_a_different_service_works(
    client, customer_auth, service, other_service
):
    when = future()
    book(client, customer_auth, service, when)
    res = client.post(API, json=payload(other_service, when), headers=customer_auth)
    assert res.status_code == 201


def test_cancelled_slot_can_be_booked_again(client, customer_auth, service):
    when = future()
    first = client.post(API, json=payload(service, when), headers=customer_auth)
    booking_id = first.json()["data"]["id"]
    cancel = client.post(f"{API}/{booking_id}/cancel", headers=customer_auth)
    assert cancel.status_code == 200

    res = client.post(API, json=payload(service, when), headers=customer_auth)
    assert res.status_code == 201


def test_price_change_does_not_change_old_booking(client, db, customer_auth, service):
    res = client.post(API, json=payload(service), headers=customer_auth)
    booking_id = res.json()["data"]["id"]

    service.price = Decimal("1234.00")
    db.commit()

    res = client.get(f"{API}/{booking_id}")
    assert res.json()["data"]["total_price"] == 800.0
    assert res.json()["data"]["service"]["price"] == 1234.0


# ---------- My bookings ----------


def test_customer_sees_only_own_bookings(
    client, db, customer_auth, customer_user, other_customer, service
):
    mine = make_booking(db, customer_user, service, future(days=3))
    make_booking(db, other_customer, service, future(days=4))

    res = client.get(f"{API}/my")
    assert res.status_code == 200
    assert [b["id"] for b in res.json()["data"]] == [mine.id]
    assert res.json()["total"] == 1


def test_my_bookings_requires_a_customer(client, service):
    assert client.get(f"{API}/my").status_code == 401


def test_admin_cannot_use_my_bookings(client, admin_auth):
    assert client.get(f"{API}/my").status_code == 403


@pytest.fixture()
def five_bookings(db, customer_user, service):
    return [
        make_booking(db, customer_user, service, future(days=i + 1)) for i in range(5)
    ]


def test_pagination(client, customer_auth, five_bookings):
    res = client.get(
        f"{API}/my",
        params={"page": 2, "limit": 2, "sort_by": "scheduled_at", "sort_order": "asc"},
    )
    body = res.json()
    assert (body["page"], body["limit"], body["total"], body["total_pages"]) == (
        2,
        2,
        5,
        3,
    )
    assert [b["id"] for b in body["data"]] == [five_bookings[2].id, five_bookings[3].id]


def test_page_beyond_last_is_empty(client, customer_auth, five_bookings):
    res = client.get(f"{API}/my", params={"page": 99})
    assert res.status_code == 200
    assert res.json()["data"] == []


@pytest.mark.parametrize("params", [{"page": 0}, {"limit": 101}, {"status": "NOPE"}])
def test_invalid_list_params(client, customer_auth, params):
    assert client.get(f"{API}/my", params=params).status_code == 422


def test_status_filter(client, db, customer_auth, customer_user, service):
    make_booking(db, customer_user, service, future(days=1))
    done = make_booking(
        db, customer_user, service, future(days=2), status=BookingStatus.COMPLETED
    )
    res = client.get(f"{API}/my", params={"status": "COMPLETED"})
    assert [b["id"] for b in res.json()["data"]] == [done.id]


def test_date_range_filter(client, customer_auth, five_bookings):
    res = client.get(
        f"{API}/my",
        params={
            "from_date": future(days=2).isoformat(),
            "to_date": future(days=4).isoformat(),
            "sort_by": "scheduled_at",
            "sort_order": "asc",
        },
    )
    ids = [b["id"] for b in res.json()["data"]]
    assert ids == [five_bookings[1].id, five_bookings[2].id, five_bookings[3].id]


def test_from_date_after_to_date(client, customer_auth):
    res = client.get(
        f"{API}/my",
        params={
            "from_date": future(days=5).isoformat(),
            "to_date": future(days=1).isoformat(),
        },
    )
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "VALIDATION_ERROR"


def test_sorting(client, db, customer_auth, customer_user, service):
    cheap = make_booking(db, customer_user, service, future(days=2))
    pricey = make_booking(
        db,
        customer_user,
        make_service(db, "Painting", price=Decimal("5000.00")),
        future(days=1),
    )
    asc = client.get(
        f"{API}/my", params={"sort_by": "total_price", "sort_order": "asc"}
    )
    assert [b["id"] for b in asc.json()["data"]] == [cheap.id, pricey.id]
    desc = client.get(
        f"{API}/my", params={"sort_by": "total_price", "sort_order": "desc"}
    )
    assert [b["id"] for b in desc.json()["data"]] == [pricey.id, cheap.id]
    by_time = client.get(
        f"{API}/my", params={"sort_by": "scheduled_at", "sort_order": "asc"}
    )
    assert [b["id"] for b in by_time.json()["data"]] == [pricey.id, cheap.id]


@pytest.mark.parametrize(
    "params",
    [
        {"sort_by": "address"},
        {"sort_by": "id; DROP TABLE bookings"},
        {"sort_order": "up"},
    ],
)
def test_invalid_sort(client, customer_auth, params):
    assert client.get(f"{API}/my", params=params).status_code == 422


def test_list_includes_nested_service(
    client, db, customer_auth, customer_user, service
):
    make_booking(db, customer_user, service)
    item = client.get(f"{API}/my").json()["data"][0]
    assert item["service"] == {
        "id": service.id,
        "name": "Home Cleaning",
        "category": "Cleaning",
        "price": 800.0,
        "duration_minutes": 60,
    }


# ---------- Details ----------


def test_owner_gets_booking(client, db, customer_auth, customer_user, service):
    booking = make_booking(db, customer_user, service)
    res = client.get(f"{API}/{booking.id}")
    assert res.status_code == 200
    assert res.json()["data"]["id"] == booking.id


def test_other_customer_gets_404(client, db, other_customer, customer_user, service):
    booking = make_booking(db, customer_user, service)
    login_as(client, other_customer.email, CUSTOMER_PASSWORD)
    res = client.get(f"{API}/{booking.id}")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "BOOKING_NOT_FOUND"


def test_admin_gets_any_booking(client, db, admin_auth, customer_user, service):
    booking = make_booking(db, customer_user, service)
    res = client.get(f"{API}/{booking.id}")
    assert res.status_code == 200
    assert res.json()["data"]["user_id"] == customer_user.id


def test_unknown_booking(client, customer_auth):
    res = client.get(f"{API}/999999")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "BOOKING_NOT_FOUND"


def test_details_without_token(client):
    assert client.get(f"{API}/1").status_code == 401


# ---------- Cancel ----------


def test_owner_cancels_pending_booking(
    client, db, customer_auth, customer_user, service
):
    booking = make_booking(db, customer_user, service)
    res = client.post(
        f"{API}/{booking.id}/cancel",
        json={"reason": "Plans changed"},
        headers=customer_auth,
    )
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["status"] == "CANCELLED"
    assert data["cancelled_at"] is not None
    assert data["cancellation_reason"] == "Plans changed"
    db.refresh(booking)
    assert booking.status == BookingStatus.CANCELLED


def test_cancel_without_body(client, db, customer_auth, customer_user, service):
    booking = make_booking(db, customer_user, service)
    res = client.post(f"{API}/{booking.id}/cancel", headers=customer_auth)
    assert res.status_code == 200
    assert res.json()["data"]["cancellation_reason"] is None


def test_owner_cancels_confirmed_booking(
    client, db, customer_auth, customer_user, service
):
    booking = make_booking(db, customer_user, service, status=BookingStatus.CONFIRMED)
    res = client.post(f"{API}/{booking.id}/cancel", headers=customer_auth)
    assert res.status_code == 200
    assert res.json()["data"]["status"] == "CANCELLED"


@pytest.mark.parametrize(
    "status",
    [BookingStatus.IN_PROGRESS, BookingStatus.COMPLETED, BookingStatus.CANCELLED],
)
def test_booking_in_wrong_status_cannot_be_cancelled(
    client, db, customer_auth, customer_user, service, status
):
    booking = make_booking(db, customer_user, service, status=status)
    res = client.post(f"{API}/{booking.id}/cancel", headers=customer_auth)
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "BOOKING_NOT_CANCELLABLE"
    db.refresh(booking)
    assert booking.status == status


def test_cancel_inside_cutoff_window(client, db, customer_auth, customer_user, service):
    soon = datetime.now(UTC) + timedelta(hours=settings.BOOKING_CANCEL_CUTOFF_HOURS - 1)
    booking = make_booking(db, customer_user, service, soon)
    res = client.post(f"{API}/{booking.id}/cancel", headers=customer_auth)
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "CANCELLATION_WINDOW_CLOSED"
    db.refresh(booking)
    assert booking.status == BookingStatus.PENDING


def test_cancel_just_outside_cutoff_window(
    client, db, customer_auth, customer_user, service
):
    later = datetime.now(UTC) + timedelta(
        hours=settings.BOOKING_CANCEL_CUTOFF_HOURS, minutes=5
    )
    booking = make_booking(db, customer_user, service, later)
    res = client.post(f"{API}/{booking.id}/cancel", headers=customer_auth)
    assert res.status_code == 200


def test_other_customer_cannot_cancel(
    client, db, customer_user, other_customer, service
):
    booking = make_booking(db, customer_user, service)
    headers = login_as(client, other_customer.email, CUSTOMER_PASSWORD)
    res = client.post(f"{API}/{booking.id}/cancel", headers=headers)
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "BOOKING_NOT_FOUND"
    db.refresh(booking)
    assert booking.status == BookingStatus.PENDING
    assert booking.cancelled_at is None


def test_admin_cannot_cancel_here(client, db, admin_auth, customer_user, service):
    booking = make_booking(db, customer_user, service)
    res = client.post(f"{API}/{booking.id}/cancel", headers=admin_auth)
    assert res.status_code == 403
    db.refresh(booking)
    assert booking.status == BookingStatus.PENDING


def test_cancel_unknown_booking(client, customer_auth):
    assert client.post(f"{API}/999999/cancel", headers=customer_auth).status_code == 404


def test_cancel_reason_too_long(client, db, customer_auth, customer_user, service):
    booking = make_booking(db, customer_user, service)
    res = client.post(
        f"{API}/{booking.id}/cancel", json={"reason": "x" * 256}, headers=customer_auth
    )
    assert res.status_code == 422


# ---------- Status rules (unit tests, no HTTP) ----------

ALLOWED = [
    (BookingStatus.PENDING, BookingStatus.CONFIRMED),
    (BookingStatus.PENDING, BookingStatus.CANCELLED),
    (BookingStatus.CONFIRMED, BookingStatus.IN_PROGRESS),
    (BookingStatus.CONFIRMED, BookingStatus.CANCELLED),
    (BookingStatus.IN_PROGRESS, BookingStatus.COMPLETED),
]

INVALID = [
    (BookingStatus.PENDING, BookingStatus.COMPLETED),
    (BookingStatus.COMPLETED, BookingStatus.PENDING),
    (BookingStatus.CANCELLED, BookingStatus.CONFIRMED),
    (BookingStatus.PENDING, BookingStatus.PENDING),
    (BookingStatus.IN_PROGRESS, BookingStatus.CANCELLED),
]


def test_transition_table_matches_the_spec():
    assert {(a, b) for a, nexts in ALLOWED_TRANSITIONS.items() for b in nexts} == set(
        ALLOWED
    )


@pytest.mark.parametrize(("current", "new"), ALLOWED)
def test_allowed_transitions_succeed(current, new):
    booking = Booking(status=current)
    change_status(booking, new)
    assert booking.status == new


@pytest.mark.parametrize(("current", "new"), INVALID)
def test_invalid_transitions_are_rejected(current, new):
    booking = Booking(id=1, status=current)
    with pytest.raises(AppError) as exc:
        change_status(booking, new)
    assert exc.value.status_code == 409
    assert exc.value.code == "INVALID_STATUS_TRANSITION"
    assert f"from {current.value} to {new.value}" in exc.value.message
    assert booking.status == current


def test_cancelling_sets_cancelled_at_and_reason():
    booking = Booking(status=BookingStatus.PENDING)
    change_status(booking, BookingStatus.CANCELLED, cancellation_reason="Changed mind")
    assert booking.cancelled_at is not None
    assert booking.cancellation_reason == "Changed mind"
