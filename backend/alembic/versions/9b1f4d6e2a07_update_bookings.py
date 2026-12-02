"""update bookings: address, phone, cancellation, indexes, slot uniqueness

Revision ID: 9b1f4d6e2a07
Revises: 7c2e9a41b8d3
Create Date: 2026-12-02 18:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "9b1f4d6e2a07"
down_revision: str | Sequence[str] | None = "7c2e9a41b8d3"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

ACTIVE_STATUSES = "status IN ('PENDING', 'CONFIRMED', 'IN_PROGRESS')"


def upgrade() -> None:
    """Upgrade schema."""
    # Address becomes required: existing rows get a placeholder first
    op.add_column(
        "bookings", sa.Column("address", sa.String(length=255), nullable=True)
    )
    op.execute("UPDATE bookings SET address = 'Address not provided'")
    op.alter_column(
        "bookings", "address", existing_type=sa.String(length=255), nullable=False
    )

    op.add_column(
        "bookings", sa.Column("contact_phone", sa.String(length=20), nullable=True)
    )
    op.add_column(
        "bookings", sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True)
    )
    op.add_column(
        "bookings",
        sa.Column("cancellation_reason", sa.String(length=255), nullable=True),
    )

    op.create_check_constraint(
        "ck_bookings_total_price_non_negative", "bookings", "total_price >= 0"
    )
    op.create_index(
        "ix_bookings_user_id_status", "bookings", ["user_id", "status"], unique=False
    )
    op.create_index(
        "ix_bookings_service_id_scheduled_at",
        "bookings",
        ["service_id", "scheduled_at"],
        unique=False,
    )
    # Only one live booking per service and start time (backstop for double booking)
    op.create_index(
        "uq_bookings_active_slot",
        "bookings",
        ["service_id", "scheduled_at"],
        unique=True,
        postgresql_where=sa.text(ACTIVE_STATUSES),
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index(
        "uq_bookings_active_slot",
        table_name="bookings",
        postgresql_where=sa.text(ACTIVE_STATUSES),
    )
    op.drop_index("ix_bookings_service_id_scheduled_at", table_name="bookings")
    op.drop_index("ix_bookings_user_id_status", table_name="bookings")
    op.drop_constraint(
        "ck_bookings_total_price_non_negative", "bookings", type_="check"
    )
    op.drop_column("bookings", "cancellation_reason")
    op.drop_column("bookings", "cancelled_at")
    op.drop_column("bookings", "contact_phone")
    op.drop_column("bookings", "address")
