"""Create demo users. Run from backend/: python -m scripts.seed"""

from sqlalchemy import select

from app.core.database import SessionLocal
from app.core.security import hash_password
from app.models import User, UserRole

DEMO_USERS = [
    ("Admin User", "admin@example.com", "Admin@1234", UserRole.ADMIN),
    ("Demo Customer", "customer@example.com", "Customer@1234", UserRole.CUSTOMER),
]


def seed() -> None:
    with SessionLocal() as db:
        for name, email, password, role in DEMO_USERS:
            if db.scalar(select(User.id).where(User.email == email)):
                print(f"exists:  {email}")
                continue
            db.add(
                User(
                    name=name,
                    email=email,
                    hashed_password=hash_password(password),
                    role=role,
                )
            )
            print(f"created: {email} ({role.value})")
        db.commit()


if __name__ == "__main__":
    seed()
