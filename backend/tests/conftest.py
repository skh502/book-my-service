import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import app.models  # noqa: F401
from app.core.config import settings
from app.core.database import Base, get_db
from app.core.security import hash_password
from app.main import app
from app.models import User, UserRole

CUSTOMER_PASSWORD = "Customer@1234"
ADMIN_PASSWORD = "Admin@1234"


@pytest.fixture(scope="session")
def engine():
    url = settings.TEST_DATABASE_URL
    if not url:
        pytest.exit("TEST_DATABASE_URL is not set", returncode=2)
    if url == settings.DATABASE_URL:
        pytest.exit("TEST_DATABASE_URL must differ from DATABASE_URL", returncode=2)
    engine = create_engine(url)
    Base.metadata.drop_all(engine)
    Base.metadata.create_all(engine)
    yield engine
    Base.metadata.drop_all(engine)
    engine.dispose()


@pytest.fixture()
def db(engine):
    """Session bound to a transaction that is rolled back after each test."""
    connection = engine.connect()
    transaction = connection.begin()
    session = sessionmaker(
        bind=connection,
        autoflush=False,
        join_transaction_mode="create_savepoint",
    )()
    yield session
    session.close()
    transaction.rollback()
    connection.close()


@pytest.fixture()
def client(db):
    def override_get_db():
        yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app, raise_server_exceptions=False) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def _make_user(db, name, email, password, role):
    user = User(
        name=name, email=email, hashed_password=hash_password(password), role=role
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@pytest.fixture()
def customer_user(db):
    return _make_user(
        db, "Test Customer", "customer@test.com", CUSTOMER_PASSWORD, UserRole.CUSTOMER
    )


@pytest.fixture()
def admin_user(db):
    return _make_user(
        db, "Test Admin", "admin@test.com", ADMIN_PASSWORD, UserRole.ADMIN
    )


def login_as(client, email: str, password: str) -> dict[str, str]:
    """Log in through the API. Cookies stay on the client; returns CSRF headers."""
    res = client.post("/api/v1/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return {"X-CSRF-Token": res.json()["data"]["csrf_token"]}


@pytest.fixture()
def customer_auth(client, customer_user):
    """Client is logged in as the customer; returns the CSRF headers."""
    return login_as(client, customer_user.email, CUSTOMER_PASSWORD)


@pytest.fixture()
def admin_auth(client, admin_user):
    """Client is logged in as the admin; returns the CSRF headers."""
    return login_as(client, admin_user.email, ADMIN_PASSWORD)
