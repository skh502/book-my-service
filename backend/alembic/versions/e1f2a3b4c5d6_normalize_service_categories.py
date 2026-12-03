"""normalize service categories

Revision ID: e1f2a3b4c5d6
Revises: c3a8e5d17f42
Create Date: 2026-12-03 12:00:00.000000

"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

# revision identifiers, used by Alembic.
revision: str = "e1f2a3b4c5d6"
down_revision: str | Sequence[str] | None = "c3a8e5d17f42"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Give every category one spelling: first letter capital, same for all."""
    bind = op.get_bind()
    rows = bind.execute(sa.text("SELECT id, category FROM services ORDER BY id")).all()
    canonical: dict[str, str] = {}
    for _id, category in rows:
        clean = " ".join(category.split())
        canonical.setdefault(clean.lower(), clean[:1].upper() + clean[1:])
    for _id, category in rows:
        clean = canonical[" ".join(category.split()).lower()]
        if clean != category:
            bind.execute(
                sa.text("UPDATE services SET category = :c WHERE id = :i"),
                {"c": clean, "i": _id},
            )


def downgrade() -> None:
    """Data fix only: the old spellings cannot be restored."""
