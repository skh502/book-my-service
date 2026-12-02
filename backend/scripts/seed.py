"""Create demo users, services and bookings.

Run from backend/ (after `alembic upgrade head`): python -m scripts.seed

Safe to run again: users and services are matched by email and name, and a
customer who already has bookings is left alone. Re-running also resets the
demo accounts' passwords to the values below. Only the demo emails are touched.
"""

from datetime import UTC, datetime, timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import Booking, BookingStatus, Service, User, UserRole

ADMIN_PASSWORD = "admin@1234"
CUSTOMER_PASSWORD = "customer@1234"

DEMO_USERS = [
    ("Admin User", "admin@example.com", ADMIN_PASSWORD, UserRole.ADMIN),
    ("Demo Customer", "customer@example.com", CUSTOMER_PASSWORD, UserRole.CUSTOMER),
    ("Sita Sharma", "sita@example.com", CUSTOMER_PASSWORD, UserRole.CUSTOMER),
    ("Ram Thapa", "ram@example.com", CUSTOMER_PASSWORD, UserRole.CUSTOMER),
    ("Maya Gurung", "maya@example.com", CUSTOMER_PASSWORD, UserRole.CUSTOMER),
]

# name, category, description, price, duration in minutes, active
DEMO_SERVICES = [
    (
        "Home Cleaning",
        "Cleaning",
        "Full home cleaning: floors, kitchen, bathrooms.",
        "1500.00",
        180,
        True,
    ),
    (
        "Sofa & Carpet Cleaning",
        "Cleaning",
        "Deep shampoo cleaning for sofas and carpets.",
        "1800.00",
        120,
        True,
    ),
    (
        "AC Repair",
        "Repair",
        "Diagnosis and repair of split and window air conditioners.",
        "800.00",
        90,
        True,
    ),
    (
        "Laptop Repair",
        "Repair",
        "Hardware and software troubleshooting for laptops.",
        "1200.00",
        60,
        True,
    ),
    (
        "Plumbing",
        "Home Maintenance",
        "Leak fixing, tap and pipe repair or replacement.",
        "600.00",
        60,
        True,
    ),
    (
        "Electrician",
        "Home Maintenance",
        "Wiring, switches, fans and light fittings.",
        "700.00",
        60,
        True,
    ),
    (
        "Wall Painting",
        "Painting",
        "Interior wall painting with paint and labour included.",
        "6500.00",
        480,
        True,
    ),
    (
        "Pest Control",
        "Cleaning",
        "Treatment for cockroaches, ants and termites.",
        "2200.00",
        90,
        True,
    ),
    (
        "Salon at Home",
        "Beauty",
        "Haircut, facial and grooming at your door.",
        "1000.00",
        75,
        True,
    ),
    (
        "Car Wash",
        "Automotive",
        "Exterior wash, interior vacuum and polish.",
        "500.00",
        45,
        True,
    ),
    (
        "Garden Maintenance",
        "Home Maintenance",
        "Lawn mowing, trimming and plant care.",
        "900.00",
        120,
        True,
    ),
    # Inactive: hidden from customers, but still part of booking history
    (
        "Water Tank Cleaning",
        "Cleaning",
        "Discontinued. Kept for past bookings.",
        "1400.00",
        120,
        False,
    ),
]

# customer email, service name, days from now (negative = past), status, notes
# Where each demo customer lives, and their phone number
CUSTOMER_CONTACTS = {
    "customer@example.com": ("Pokhari Gau, Kathmandu", "9800000001"),
    "sita@example.com": ("Lakeside 6, Pokhara", "9800000002"),
    "ram@example.com": ("Baneshwor 10, Kathmandu", "9800000003"),
    "maya@example.com": ("Kupondole, Lalitpur", "9800000004"),
}

DEMO_BOOKINGS = [
    (
        "customer@example.com",
        "Home Cleaning",
        -14,
        BookingStatus.COMPLETED,
        "Please bring your own supplies.",
    ),
    (
        "customer@example.com",
        "AC Repair",
        3,
        BookingStatus.CONFIRMED,
        "Bedroom AC is not cooling.",
    ),
    ("customer@example.com", "Car Wash", 7, BookingStatus.PENDING, None),
    ("sita@example.com", "Salon at Home", -5, BookingStatus.COMPLETED, None),
    (
        "sita@example.com",
        "Water Tank Cleaning",
        -30,
        BookingStatus.COMPLETED,
        "Rooftop tank.",
    ),
    (
        "sita@example.com",
        "Plumbing",
        2,
        BookingStatus.CONFIRMED,
        "Kitchen tap is leaking.",
    ),
    (
        "ram@example.com",
        "Wall Painting",
        10,
        BookingStatus.PENDING,
        "Two bedrooms, light colours.",
    ),
    (
        "ram@example.com",
        "Laptop Repair",
        -2,
        BookingStatus.CANCELLED,
        "Fixed it myself, thanks.",
    ),
    (
        "ram@example.com",
        "Electrician",
        0,
        BookingStatus.IN_PROGRESS,
        "Fan and two switches.",
    ),
    ("maya@example.com", "Pest Control", -9, BookingStatus.COMPLETED, None),
    ("maya@example.com", "Home Cleaning", 5, BookingStatus.CONFIRMED, None),
]


def seed_users(db: Session) -> dict[str, User]:
    users: dict[str, User] = {}
    for name, email, password, role in DEMO_USERS:
        user = db.scalar(select(User).where(User.email == email))
        if user is None:
            user = User(
                name=name,
                email=email,
                hashed_password=hash_password(password),
                role=role,
            )
            db.add(user)
            print(f"created user:    {email} ({role.value})")
        else:
            user.hashed_password = hash_password(password)
            print(f"reset password:  {email}")
        users[email] = user
    db.flush()
    return users


def seed_services(db: Session) -> dict[str, Service]:
    services: dict[str, Service] = {}
    for name, category, description, price, duration, active in DEMO_SERVICES:
        service = db.scalar(
            select(Service).where(func.lower(Service.name) == name.lower())
        )
        if service is None:
            service = Service(
                name=name,
                category=category,
                description=description,
                price=Decimal(price),
                duration_minutes=duration,
                is_active=active,
            )
            db.add(service)
            print(f"created service: {name}{'' if active else ' (inactive)'}")
        else:
            print(f"service exists:  {name}")
        services[name] = service
    db.flush()
    return services


def seed_bookings(
    db: Session, users: dict[str, User], services: dict[str, Service]
) -> None:
    now = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
    # Customers who already have bookings are skipped, so re-running adds nothing
    already_booked = set(db.scalars(select(Booking.user_id).distinct()))
    for email, service_name, days, status, notes in DEMO_BOOKINGS:
        user, service = users[email], services[service_name]
        if user.id in already_booked:
            continue
        scheduled_at = (now + timedelta(days=days)).replace(hour=10)
        address, phone = CUSTOMER_CONTACTS[email]
        booking = Booking(
            user_id=user.id,
            service_id=service.id,
            scheduled_at=scheduled_at,
            status=status,
            address=address,
            contact_phone=phone,
            notes=notes,
            # Price is copied at booking time, so later price edits don't change it
            total_price=service.price,
        )
        if status == BookingStatus.CANCELLED:
            booking.cancelled_at = scheduled_at - timedelta(days=1)
            booking.cancellation_reason = "Plans changed"
        db.add(booking)
        print(f"created booking: {email} -> {service_name} ({status.value})")


def seed() -> None:
    with SessionLocal() as db:
        users = seed_users(db)
        services = seed_services(db)
        seed_bookings(db, users, services)
        db.commit()


if __name__ == "__main__":
    seed()
