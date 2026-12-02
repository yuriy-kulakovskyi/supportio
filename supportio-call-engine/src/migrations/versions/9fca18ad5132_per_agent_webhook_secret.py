"""per-agent webhook secret

Revision ID: 9fca18ad5132
Revises: 03f89ba5a5be
Create Date: 2026-12-02 10:30:00.000000

Each agent proves its webhook calls with a secret of its own. Only SHA-256
digests are stored. The previous digest stays valid until
`previous_secret_valid_until`, so a rotation never fails a call in flight.
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "9fca18ad5132"
down_revision: str | None = "03f89ba5a5be"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column(
        "agents", sa.Column("webhook_secret_hash", sa.String(length=64), nullable=True)
    )
    op.add_column(
        "agents",
        sa.Column(
            "previous_webhook_secret_hash", sa.String(length=64), nullable=True
        ),
    )
    op.add_column(
        "agents",
        sa.Column(
            "previous_secret_valid_until", sa.DateTime(timezone=True), nullable=True
        ),
    )


def downgrade() -> None:
    op.drop_column("agents", "previous_secret_valid_until")
    op.drop_column("agents", "previous_webhook_secret_hash")
    op.drop_column("agents", "webhook_secret_hash")
