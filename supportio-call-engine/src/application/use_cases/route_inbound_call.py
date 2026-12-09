"""Use case: an inbound call is starting; name the assistant that answers it,
or refuse the call before anyone speaks.

A caller who withholds their number is refused: their call could never be
filed under a caller, and the business service accepts no call without one.
"""

import logging
from dataclasses import dataclass

from src.application.ports.log_context import LogContext
from src.application.services.agent_service import AgentService
from src.application.services.call_routing_service import CallRoutingService
from src.domain.errors.routing import CallRoutingError
from src.domain.value_objects.phone import E164Number, InvalidPhoneNumberError

logger = logging.getLogger(__name__)

DEFAULT_LANGUAGE = "en"

# Spoken by Vapi before it hangs up, in the agent's language.
WITHHELD_NUMBER_MESSAGES = {
    "en": "Sorry, we can't take calls from hidden numbers. "
    "Please call again with your number shown.",
    "uk": "Вибачте, ми не приймаємо дзвінки з прихованих номерів. "
    "Будь ласка, зателефонуйте ще раз, не приховуючи номер.",
}
# What Twilio sends as the caller for a hidden number: the reason spelled on
# a keypad. They parse as numbers, so they are matched by value.
WITHHELD_PLACEHOLDERS = frozenset(
    {
        "+266696687",  # ANONYMOUS
        "+7378742833",  # RESTRICTED
        "+86282452253",  # UNAVAILABLE
        "+8656696",  # UNKNOWN
        "+2562533",  # BLOCKED
    }
)

# No agent to take the call, so no language to choose by.
UNAVAILABLE_MESSAGE = "Sorry, this number is not taking calls right now."


@dataclass(frozen=True, slots=True)
class RouteInboundCallCommand:
    # As Vapi sent them: either may be missing or malformed.
    dialled_number: str | None
    caller_number: str | None


@dataclass(frozen=True, slots=True)
class RouteDecision:
    # Exactly one of the two is set.
    assistant_id: str | None = None
    refusal: str | None = None


class RouteInboundCallUseCase:
    def __init__(
        self,
        call_routing: CallRoutingService,
        agents: AgentService,
        log_context: LogContext,
    ) -> None:
        self._call_routing = call_routing
        self._agents = agents
        self._log_context = log_context

    async def execute(self, command: RouteInboundCallCommand) -> RouteDecision:
        dialled = _parse(command.dialled_number)
        if dialled is None:
            logger.warning("Inbound call to an unreadable number refused")
            return RouteDecision(refusal=UNAVAILABLE_MESSAGE)
        try:
            agent_id = await self._call_routing.resolve_agent_id(dialled)
        except CallRoutingError as error:
            # The class only: its text names the number.
            logger.warning(
                "Inbound call to %s refused: %s",
                dialled.masked(),
                type(error).__name__,
            )
            return RouteDecision(refusal=UNAVAILABLE_MESSAGE)

        agent = await self._agents.get(agent_id)
        self._log_context.bind_agent(agent_id)
        if agent is None or agent.vapi_assistant_id is None:
            logger.warning("Inbound call refused: the agent has no assistant")
            return RouteDecision(refusal=UNAVAILABLE_MESSAGE)
        self._log_context.bind_business(agent.business_id)

        caller = _parse(command.caller_number)
        if caller is None or caller.value in WITHHELD_PLACEHOLDERS:
            logger.info("Inbound call from a withheld number refused")
            return RouteDecision(
                refusal=WITHHELD_NUMBER_MESSAGES.get(
                    agent.language, WITHHELD_NUMBER_MESSAGES[DEFAULT_LANGUAGE]
                )
            )

        return RouteDecision(assistant_id=agent.vapi_assistant_id)


def _parse(raw: str | None) -> E164Number | None:
    """None for a number that is missing or not a number at all ('anonymous')."""
    if not raw:
        return None
    try:
        return E164Number.parse(raw)
    except InvalidPhoneNumberError:
        return None
