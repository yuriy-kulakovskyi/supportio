import uuid
from dataclasses import dataclass, field
from datetime import datetime

from src.domain.value_objects.phone import E164Number

# Long enough for any real name; a model reply longer than this is not one.
MAX_NAME_LENGTH = 100


@dataclass(slots=True)
class CallerProfile:
    """What an agent knows about one caller beyond any single call.

    Call summaries are written for the conversation, not for the person, and
    they routinely leave the caller's name out. Facts that stay true from
    one call to the next are kept here instead, so recall never depends on
    the right summary happening to rank first.
    """

    agent_id: uuid.UUID
    caller_number: E164Number

    # As the caller said it on a call; None until they have.
    name: str | None = None

    id: uuid.UUID = field(default_factory=uuid.uuid4)
    # Set by the service that creates the entity, from its Clock; never
    # defaulted here or by the database, so the caller decides the moment.
    created_at: datetime = field(kw_only=True)
    updated_at: datetime | None = None

    def learn_name(self, name: str) -> bool:
        """Remember the name the caller gave; True when that changed anything.

        A later call that never mentions the name leaves it alone: only a
        name actually given replaces the one on file.
        """
        cleaned = " ".join(name.split())
        if not cleaned or len(cleaned) > MAX_NAME_LENGTH or cleaned == self.name:
            return False
        self.name = cleaned
        return True
