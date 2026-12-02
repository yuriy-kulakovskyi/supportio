"""Which shared rows an agent may draw on: one rule for every table that shares.

Knowledge and resolved cases are both shared across a business. Keeping the
rule in one place means the two can never drift into different answers to
"what can this agent see".
"""

import uuid

from sqlalchemy import ColumnElement, and_, or_
from sqlalchemy.orm import InstrumentedAttribute

from src.domain.value_objects.business import BusinessSlug


def business_scope(
    business_column: InstrumentedAttribute[str | None],
    agent_column: InstrumentedAttribute[uuid.UUID | None],
    business_id: BusinessSlug | None,
    agent_id: uuid.UUID,
) -> ColumnElement[bool]:
    """Rows of the agent's business, plus the agent's own business-less rows.

    An agent without a business sees its own rows alone. There is no global
    pool: an unknown business never widens the scope.
    """
    # Defence in depth: a falsy slug must never become `business_id = ''`,
    # which would be a bucket shared by every unrelated agent.
    business = str(business_id) if business_id else None
    if not business:
        return agent_column == agent_id
    return or_(
        business_column == business,
        and_(business_column.is_(None), agent_column == agent_id),
    )
