"""created_at is set by the caller, not the database

Revision ID: a7c3e9d41b20
Revises: f92dff5a4854
Create Date: 2026-12-01 12:00:00.000000

The use case that creates an entity stamps `created_at` from its Clock. The
`now()` default is dropped so that a write which forgot to set it fails on the
NOT NULL constraint instead of being stamped silently. Existing rows keep the
values they already have.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "a7c3e9d41b20"
down_revision: str | None = "f92dff5a4854"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None

TABLES = ("agents", "phone_numbers", "knowledge", "calls", "bottlenecks")


def upgrade() -> None:
    for table in TABLES:
        op.alter_column(table, "created_at", server_default=None)


def downgrade() -> None:
    for table in TABLES:
        op.alter_column(table, "created_at", server_default=sa.func.now())
