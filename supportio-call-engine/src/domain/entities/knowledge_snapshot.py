from dataclasses import dataclass, field
from datetime import datetime

from src.domain.value_objects.business import BusinessSlug


@dataclass(slots=True)
class KnowledgeSnapshot:
    """The last knowledge snapshot applied for a business, by the time the
    business service stamped it. Older or repeated snapshots are dropped, so
    a redelivered or overtaken message never brings old knowledge back."""

    business_id: BusinessSlug
    updated_at: datetime
    # Set by the service that creates the entity, from its Clock.
    created_at: datetime = field(kw_only=True)

    def is_stale(self, updated_at: datetime) -> bool:
        return updated_at <= self.updated_at

    def advance(self, updated_at: datetime) -> None:
        self.updated_at = updated_at
