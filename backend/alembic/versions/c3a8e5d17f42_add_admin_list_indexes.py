"""add indexes for admin lists

Revision ID: c3a8e5d17f42
Revises: 9b1f4d6e2a07
Create Date: 2026-12-02 19:00:00.000000

"""

from collections.abc import Sequence

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "c3a8e5d17f42"
down_revision: str | Sequence[str] | None = "9b1f4d6e2a07"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    # Date filters and sorting on the admin booking list
    op.create_index(
        op.f("ix_bookings_scheduled_at"), "bookings", ["scheduled_at"], unique=False
    )
    op.create_index("ix_bookings_created_at", "bookings", ["created_at"], unique=False)
    # Role filter on the admin user list (email is already indexed)
    op.create_index(op.f("ix_users_role"), "users", ["role"], unique=False)


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(op.f("ix_users_role"), table_name="users")
    op.drop_index("ix_bookings_created_at", table_name="bookings")
    op.drop_index(op.f("ix_bookings_scheduled_at"), table_name="bookings")
