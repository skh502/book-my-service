"""update services constraints and indexes

Revision ID: 7c2e9a41b8d3
Revises: 585755369f95
Create Date: 2026-12-02 17:10:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "7c2e9a41b8d3"
down_revision: str | Sequence[str] | None = "585755369f95"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Upgrade schema."""
    # Category becomes required: give existing rows a default first
    op.execute("UPDATE services SET category = 'General' WHERE category IS NULL")
    op.alter_column(
        "services", "category", existing_type=sa.String(length=100), nullable=False
    )

    # Price must be greater than 0 (was: not negative)
    op.drop_constraint("ck_services_price_non_negative", "services", type_="check")
    op.create_check_constraint("ck_services_price_positive", "services", "price > 0")

    op.create_index(
        op.f("ix_services_is_active"), "services", ["is_active"], unique=False
    )
    # Service names are unique, ignoring case
    op.create_index(
        "uq_services_name_lower", "services", [sa.text("lower(name)")], unique=True
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_index("uq_services_name_lower", table_name="services")
    op.drop_index(op.f("ix_services_is_active"), table_name="services")

    op.drop_constraint("ck_services_price_positive", "services", type_="check")
    op.create_check_constraint(
        "ck_services_price_non_negative", "services", "price >= 0"
    )

    op.alter_column(
        "services", "category", existing_type=sa.String(length=100), nullable=True
    )
