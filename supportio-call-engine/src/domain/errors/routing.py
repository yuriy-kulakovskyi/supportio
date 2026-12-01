"""Why an inbound call could not be tied to an agent or a business.

Domain errors rather than service ones: the controllers and CLIs that turn
them into replies may only see the domain and the use cases.
"""

import uuid

from src.domain.value_objects.phone import E164Number


class CallRoutingError(LookupError):
    """A call could not be routed. The message is safe to hand to the caller:
    phone numbers in it are masked."""


class PhoneNumberNotFoundError(CallRoutingError):
    def __init__(self, number: E164Number) -> None:
        super().__init__(f"Phone number {number.masked()} is not registered.")


class PhoneNumberNotRoutableError(CallRoutingError):
    def __init__(self, number: E164Number) -> None:
        super().__init__(
            f"Phone number {number.masked()} is inactive or has no agent assigned."
        )


class AgentNotFoundError(CallRoutingError):
    def __init__(self, agent_id: uuid.UUID) -> None:
        super().__init__(f"Agent {agent_id} does not exist.")


class AgentInactiveError(CallRoutingError):
    def __init__(self, agent_id: uuid.UUID) -> None:
        super().__init__(f"Agent {agent_id} is inactive.")


class BusinessNotAssignedError(CallRoutingError):
    """The agent exists but belongs to no business.

    Not necessarily fatal: callers that can work in the agent's own scope
    catch this and carry on without a business.
    """

    def __init__(self, agent_id: uuid.UUID) -> None:
        super().__init__(f"Agent {agent_id} is not assigned to a business.")
