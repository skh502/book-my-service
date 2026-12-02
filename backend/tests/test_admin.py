from datetime import UTC, datetime, timedelta
from decimal import Decimal

import pytest

from app.core.security import hash_password
from app.models import Booking, BookingStatus, Service, User, UserRole
from tests.conftest import CUSTOMER_PASSWORD

API = "/api/v1/admin"
BOOKINGS = f"{API}/bookings"
USERS = f"{API}/users"
DASHBOARD = f"{API}/dashboard"

P = BookingStatus.PENDING
C = BookingStatus.CONFIRMED
I = BookingStatus.IN_PROGRESS  # noqa: E741
D = BookingStatus.COMPLETED
X = BookingStatus.CANCELLED


def future(days=5, hour=10, minute=0):
    base = datetime.now(UTC) + timedelta(days=days)
    return base.replace(hour=hour, minute=minute, second=0, microsecond=0)


def make_user(db, name, email, role=UserRole.CUSTOMER, is_active=True):
    user = User(
        name=name,
        email=email,
        hashed_password=hash_password(CUSTOMER_PASSWORD),
        role=role,
        is_active=is_active,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


def make_service(db, name, price="800.00", **overrides):
    service = Service(
        name=name,
        description=None,
        category=overrides.pop("category", "Cleaning"),
        price=Decimal(price),
        duration_minutes=60,
        is_active=overrides.pop("is_active", True),
    )
    db.add(service)
    db.commit()
    db.refresh(service)
    return service


def make_booking(db, user, service, when=None, status=P, **kw):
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


@pytest.fixture()
def alice(db):
    return make_user(db, "Alice Rai", "alice@test.com")


@pytest.fixture()
def bob(db):
    return make_user(db, "Bob Karki", "bob@test.com")


@pytest.fixture()
def cleaning(db):
    return make_service(db, "Home Cleaning", "800.00")


@pytest.fixture()
def repair(db):
    return make_service(db, "AC Repair", "1200.00", category="Repair")


@pytest.fixture()
def bookings(db, alice, bob, cleaning, repair):
    """Five bookings, one per status, from two customers and two services."""
    return {
        "pending": make_booking(db, alice, cleaning, future(days=1), P),
        "confirmed": make_booking(db, alice, repair, future(days=2), C),
        "in_progress": make_booking(db, bob, cleaning, future(days=3), I),
        "completed": make_booking(db, bob, repair, future(days=4), D),
        "cancelled": make_booking(
            db,
            bob,
            cleaning,
            future(days=5),
            X,
            cancelled_at=datetime.now(UTC),
            cancellation_reason="Changed my mind",
        ),
    }


def ids(res):
    return [b["id"] for b in res.json()["data"]]


# ---------- Access control ----------

ENDPOINTS = [
    ("get", BOOKINGS),
    ("get", f"{BOOKINGS}/1"),
    ("patch", f"{BOOKINGS}/1/status"),
    ("get", USERS),
    ("get", DASHBOARD),
]


def call(client, method, url, headers=None):
    kwargs = {"json": {"status": "CONFIRMED"}} if method == "patch" else {}
    return getattr(client, method)(url, headers=headers, **kwargs)


@pytest.mark.parametrize(("method", "url"), ENDPOINTS)
def test_admin_endpoints_need_a_token(client, method, url):
    assert call(client, method, url).status_code == 401


@pytest.mark.parametrize(("method", "url"), ENDPOINTS)
def test_admin_endpoints_reject_customers(client, customer_auth, method, url):
    res = call(client, method, url, customer_auth)
    assert res.status_code == 403
    assert res.json()["error"]["code"] == "FORBIDDEN"


# ---------- Booking list ----------


def test_admin_sees_bookings_from_all_customers(client, admin_auth, bookings):
    res = client.get(BOOKINGS)
    assert res.status_code == 200
    assert res.json()["total"] == 5
    first = res.json()["data"][0]
    assert set(first["customer"]) == {"id", "name", "email"}
    assert first["service"]["name"] in {"Home Cleaning", "AC Repair"}
    assert {b["customer"]["name"] for b in res.json()["data"]} == {
        "Alice Rai",
        "Bob Karki",
    }


def test_list_is_newest_first_by_default(client, admin_auth, bookings):
    expected = [b.id for b in sorted(bookings.values(), key=lambda b: -b.id)]
    assert ids(client.get(BOOKINGS)) == expected


def test_pagination(client, admin_auth, bookings):
    res = client.get(BOOKINGS, params={"page": 2, "limit": 2})
    body = res.json()
    assert (body["page"], body["limit"], body["total"], body["total_pages"]) == (
        2,
        2,
        5,
        3,
    )
    assert len(body["data"]) == 2


def test_page_beyond_last_is_empty(client, admin_auth, bookings):
    res = client.get(BOOKINGS, params={"page": 99})
    assert res.status_code == 200
    assert res.json()["data"] == []


@pytest.mark.parametrize("params", [{"page": 0}, {"limit": 101}, {"status": "NOPE"}])
def test_invalid_list_params(client, admin_auth, params):
    assert client.get(BOOKINGS, params=params).status_code == 422


def test_status_filter(client, admin_auth, bookings):
    res = client.get(BOOKINGS, params={"status": "CONFIRMED"})
    assert ids(res) == [bookings["confirmed"].id]


def test_date_range_filter(client, admin_auth, bookings):
    res = client.get(
        BOOKINGS,
        params={
            "from_date": future(days=2).isoformat(),
            "to_date": future(days=4).isoformat(),
            "sort_by": "scheduled_at",
            "sort_order": "asc",
        },
    )
    assert ids(res) == [
        bookings["confirmed"].id,
        bookings["in_progress"].id,
        bookings["completed"].id,
    ]


def test_from_date_after_to_date(client, admin_auth):
    res = client.get(
        BOOKINGS,
        params={
            "from_date": future(days=5).isoformat(),
            "to_date": future(days=1).isoformat(),
        },
    )
    assert res.status_code == 422
    assert res.json()["error"]["code"] == "VALIDATION_ERROR"


def test_filter_by_service_and_customer(
    client, admin_auth, bookings, alice, bob, repair
):
    by_service = client.get(BOOKINGS, params={"service_id": repair.id})
    assert sorted(ids(by_service)) == sorted(
        [bookings["confirmed"].id, bookings["completed"].id]
    )
    by_user = client.get(BOOKINGS, params={"user_id": alice.id})
    assert sorted(ids(by_user)) == sorted(
        [bookings["pending"].id, bookings["confirmed"].id]
    )
    both = client.get(BOOKINGS, params={"user_id": bob.id, "service_id": repair.id})
    assert ids(both) == [bookings["completed"].id]


def test_search_by_customer_name_and_email_case_insensitively(
    client, admin_auth, bookings
):
    by_name = client.get(BOOKINGS, params={"search": "ALICE"})
    assert by_name.json()["total"] == 2
    by_email = client.get(BOOKINGS, params={"search": "Bob@Test"})
    assert by_email.json()["total"] == 3
    assert client.get(BOOKINGS, params={"search": "nobody"}).json()["total"] == 0


def test_search_treats_wildcards_literally(client, admin_auth, bookings):
    assert client.get(BOOKINGS, params={"search": "%"}).json()["total"] == 0
    assert client.get(BOOKINGS, params={"search": "_"}).json()["total"] == 0


def test_sorting(client, admin_auth, bookings):
    by_price = client.get(
        BOOKINGS,
        params={"sort_by": "total_price", "sort_order": "desc", "limit": 100},
    )
    prices = [b["total_price"] for b in by_price.json()["data"]]
    assert prices == sorted(prices, reverse=True)

    by_time = client.get(
        BOOKINGS, params={"sort_by": "scheduled_at", "sort_order": "asc"}
    )
    assert ids(by_time)[0] == bookings["pending"].id

    by_status = client.get(BOOKINGS, params={"sort_by": "status", "sort_order": "asc"})
    assert by_status.status_code == 200
    assert by_status.json()["data"][0]["status"] == "PENDING"


@pytest.mark.parametrize(
    "params",
    [
        {"sort_by": "address"},
        {"sort_by": "id; DROP TABLE bookings"},
        {"sort_order": "up"},
    ],
)
def test_invalid_sort(client, admin_auth, params):
    assert client.get(BOOKINGS, params=params).status_code == 422


@pytest.mark.parametrize(
    ("status", "allowed"),
    [
        (P, ["CONFIRMED", "CANCELLED"]),
        (C, ["IN_PROGRESS", "CANCELLED"]),
        (I, ["COMPLETED"]),
        (D, []),
        (X, []),
    ],
)
def test_allowed_next_statuses(
    client, db, admin_auth, alice, cleaning, status, allowed
):
    booking = make_booking(db, alice, cleaning, status=status)
    listed = client.get(BOOKINGS).json()["data"][0]
    assert listed["allowed_next_statuses"] == allowed
    one = client.get(f"{BOOKINGS}/{booking.id}").json()["data"]
    assert one["allowed_next_statuses"] == allowed


# ---------- Booking details ----------


def test_admin_gets_any_booking(client, admin_auth, bookings, alice):
    res = client.get(f"{BOOKINGS}/{bookings['pending'].id}")
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["customer"] == {
        "id": alice.id,
        "name": "Alice Rai",
        "email": "alice@test.com",
    }
    assert data["address"] == "Pokhari Gau, Kathmandu"
    assert data["service"]["name"] == "Home Cleaning"
    assert data["status"] == "PENDING"


def test_unknown_booking(client, admin_auth):
    res = client.get(f"{BOOKINGS}/999999")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "BOOKING_NOT_FOUND"


# ---------- Status update ----------


def set_status(client, headers, booking_id, status, **body):
    return client.patch(
        f"{BOOKINGS}/{booking_id}/status",
        json={"status": status, **body},
        headers=headers,
    )


def test_full_lifecycle(client, admin_auth, db, alice, cleaning):
    booking = make_booking(db, alice, cleaning)
    for step in ["CONFIRMED", "IN_PROGRESS", "COMPLETED"]:
        res = set_status(client, admin_auth, booking.id, step)
        assert res.status_code == 200, res.text
        assert res.json()["data"]["status"] == step
    final = res.json()["data"]
    assert final["allowed_next_statuses"] == []
    assert final["customer"]["name"] == "Alice Rai"
    db.refresh(booking)
    assert booking.status == D


@pytest.mark.parametrize("start", [P, C])
def test_admin_cancels_and_slot_is_free_again(
    client, admin_auth, db, alice, bob, cleaning, start
):
    when = future(days=7)
    booking = make_booking(db, alice, cleaning, when, start)
    res = set_status(client, admin_auth, booking.id, "CANCELLED", reason="Staff sick")
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["status"] == "CANCELLED"
    assert data["cancelled_at"] is not None
    assert data["cancellation_reason"] == "Staff sick"

    # The same slot can be booked again (a unique index would reject it otherwise)
    again = make_booking(db, bob, cleaning, when, P)
    assert again.id != booking.id


def test_admin_cancel_ignores_the_customer_cutoff_window(
    client, admin_auth, db, alice, cleaning
):
    booking = make_booking(
        db, alice, cleaning, datetime.now(UTC) + timedelta(minutes=30), P
    )
    res = set_status(client, admin_auth, booking.id, "CANCELLED")
    assert res.status_code == 200
    assert res.json()["data"]["cancellation_reason"] is None


def test_reason_is_only_kept_for_cancellation(client, admin_auth, db, alice, cleaning):
    booking = make_booking(db, alice, cleaning)
    res = set_status(client, admin_auth, booking.id, "CONFIRMED", reason="ignored")
    assert res.status_code == 200
    assert res.json()["data"]["cancellation_reason"] is None


@pytest.mark.parametrize(
    ("current", "new"),
    [
        (P, "COMPLETED"),
        (D, "PENDING"),
        (X, "CONFIRMED"),
        (C, "PENDING"),
        (P, "PENDING"),
    ],
)
def test_invalid_changes_are_rejected(
    client, admin_auth, db, alice, cleaning, current, new
):
    booking = make_booking(db, alice, cleaning, status=current)
    res = set_status(client, admin_auth, booking.id, new)
    assert res.status_code == 409
    assert res.json()["error"]["code"] == "INVALID_STATUS_TRANSITION"
    assert f"from {current.value} to {new}" in res.json()["message"]
    db.refresh(booking)
    assert booking.status == current


def test_unknown_status_value(client, admin_auth, db, alice, cleaning):
    booking = make_booking(db, alice, cleaning)
    res = set_status(client, admin_auth, booking.id, "FLYING")
    assert res.status_code == 422


def test_missing_status(client, admin_auth, db, alice, cleaning):
    booking = make_booking(db, alice, cleaning)
    res = client.patch(f"{BOOKINGS}/{booking.id}/status", json={}, headers=admin_auth)
    assert res.status_code == 422


def test_update_unknown_booking(client, admin_auth):
    res = set_status(client, admin_auth, 999999, "CONFIRMED")
    assert res.status_code == 404
    assert res.json()["error"]["code"] == "BOOKING_NOT_FOUND"


def test_customer_cannot_update_status(client, db, customer_auth, alice, cleaning):
    booking = make_booking(db, alice, cleaning)
    res = set_status(client, customer_auth, booking.id, "CONFIRMED")
    assert res.status_code == 403
    db.refresh(booking)
    assert booking.status == P


# ---------- Users ----------


def test_admin_lists_users_with_pagination(client, admin_auth, alice, bob):
    res = client.get(USERS, params={"limit": 2, "page": 1})
    body = res.json()
    assert res.status_code == 200
    # admin_user, alice and bob
    assert (body["page"], body["limit"], body["total"], body["total_pages"]) == (
        1,
        2,
        3,
        2,
    )
    assert len(body["data"]) == 2
    assert client.get(USERS, params={"page": 99}).json()["data"] == []


def test_users_search_by_name_and_email(client, admin_auth, alice, bob):
    by_name = client.get(USERS, params={"search": "ALICE"})
    assert [u["email"] for u in by_name.json()["data"]] == ["alice@test.com"]
    by_email = client.get(USERS, params={"search": "bob@TEST"})
    assert [u["name"] for u in by_email.json()["data"]] == ["Bob Karki"]


def test_users_role_and_active_filters(client, db, admin_auth, admin_user, alice, bob):
    make_user(db, "Gone Customer", "gone@test.com", is_active=False)
    admins = client.get(USERS, params={"role": "ADMIN"})
    assert [u["email"] for u in admins.json()["data"]] == [admin_user.email]
    customers = client.get(USERS, params={"role": "CUSTOMER", "limit": 100})
    assert customers.json()["total"] == 3
    inactive = client.get(USERS, params={"is_active": "false"})
    assert [u["email"] for u in inactive.json()["data"]] == ["gone@test.com"]
    active = client.get(USERS, params={"is_active": "true"})
    assert active.json()["total"] == 3


def test_users_sorting(client, admin_auth, alice, bob):
    asc = client.get(USERS, params={"sort_by": "name", "sort_order": "asc"})
    names = [u["name"] for u in asc.json()["data"]]
    assert names == sorted(names, key=str.lower)
    assert client.get(USERS, params={"sort_by": "password"}).status_code == 422


def test_users_never_expose_password_data(client, admin_auth, alice):
    res = client.get(USERS, params={"limit": 100})
    expected = {
        "id",
        "name",
        "email",
        "role",
        "is_active",
        "created_at",
        "bookings_count",
    }
    for user in res.json()["data"]:
        assert set(user) == expected
    text = res.text.lower()
    assert "password" not in text
    assert "hash" not in text


def test_bookings_count(client, admin_auth, bookings, alice, bob, admin_user):
    counts = {
        u["email"]: u["bookings_count"]
        for u in client.get(USERS, params={"limit": 100}).json()["data"]
    }
    assert counts[alice.email] == 2
    assert counts[bob.email] == 3
    assert counts[admin_user.email] == 0


# ---------- Dashboard ----------


def test_dashboard_counts_every_status(client, admin_auth, bookings, alice):
    res = client.get(DASHBOARD)
    assert res.status_code == 200
    data = res.json()["data"]
    assert data["bookings"]["total"] == 5
    assert data["bookings"]["by_status"] == {
        "PENDING": 1,
        "CONFIRMED": 1,
        "IN_PROGRESS": 1,
        "COMPLETED": 1,
        "CANCELLED": 1,
    }


def test_dashboard_with_no_bookings_returns_zeros(client, admin_auth):
    data = client.get(DASHBOARD).json()["data"]
    assert data["bookings"]["total"] == 0
    assert data["bookings"]["by_status"] == {
        "PENDING": 0,
        "CONFIRMED": 0,
        "IN_PROGRESS": 0,
        "COMPLETED": 0,
        "CANCELLED": 0,
    }
    assert data["revenue"] == 0
    assert data["recent_bookings"] == []


def test_dashboard_services_and_customers(client, db, admin_auth, bookings, alice, bob):
    make_service(db, "Old Service", is_active=False)
    data = client.get(DASHBOARD).json()["data"]
    assert data["services"] == {"total": 3, "active": 2, "inactive": 1}
    # alice and bob, not the admin
    assert data["users"] == {"customers": 2}


def test_revenue_counts_only_completed_bookings(
    client, db, admin_auth, bob, cleaning, repair
):
    make_booking(db, bob, cleaning, future(days=1), D)
    make_booking(db, bob, repair, future(days=2), D)
    make_booking(db, bob, cleaning, future(days=3), P)
    make_booking(db, bob, cleaning, future(days=4), C)
    make_booking(db, bob, repair, future(days=5), X)
    data = client.get(DASHBOARD).json()["data"]
    assert data["revenue"] == 2000.0  # 800 + 1200


def test_revenue_uses_the_stored_price_snapshot(client, db, admin_auth, bob, cleaning):
    make_booking(db, bob, cleaning, future(days=1), D)
    cleaning.price = Decimal("9999.00")
    db.commit()
    assert client.get(DASHBOARD).json()["data"]["revenue"] == 800.0


def test_recent_bookings_are_the_latest_five(client, db, admin_auth, alice, cleaning):
    created = [make_booking(db, alice, cleaning, future(days=i + 1)) for i in range(7)]
    recent = client.get(DASHBOARD).json()["data"]["recent_bookings"]
    assert len(recent) == 5
    assert [b["id"] for b in recent] == [b.id for b in reversed(created[-5:])]
    assert recent[0]["customer"]["name"] == "Alice Rai"
    assert recent[0]["allowed_next_statuses"] == ["CONFIRMED", "CANCELLED"]
