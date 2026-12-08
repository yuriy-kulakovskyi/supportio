"""The handler for messages from the portal: read one, run one use case.

The SQS consumer in the worker calls it with each message body; a request
handler would do the same for HTTP.
"""

import json
from collections.abc import Callable
from contextlib import AbstractAsyncContextManager
from dataclasses import dataclass

from src.application.handlers.messages.mapping import (
    to_deactivate_command,
    to_upsert_command,
)
from src.application.use_cases.deactivate_agent import DeactivateAgentUseCase
from src.application.use_cases.upsert_agent_from_business import (
    UpsertAgentFromBusinessCommand,
    UpsertAgentFromBusinessUseCase,
)
from src.infrastructure.messaging.contract import (
    AgentUpserted,
    UnreadableMessageError,
    parse_inbound,
)


@dataclass(frozen=True, slots=True)
class InboundUseCases:
    upsert: UpsertAgentFromBusinessUseCase
    deactivate: DeactivateAgentUseCase


# One transaction per message, committed on a clean exit only.
UnitOfWork = Callable[[], AbstractAsyncContextManager[InboundUseCases]]


class InboundMessageHandler:
    def __init__(self, unit_of_work: UnitOfWork) -> None:
        self._unit_of_work = unit_of_work

    async def __call__(self, body: str) -> None:
        """Apply one message. Raises UnreadableMessageError for one that can
        never be applied; any other error is worth another try."""
        try:
            _, payload = parse_inbound(json.loads(body))
            command = (
                to_upsert_command(payload)
                if isinstance(payload, AgentUpserted)
                else to_deactivate_command(payload)
            )
        except UnreadableMessageError:
            raise
        except json.JSONDecodeError:
            raise UnreadableMessageError("The body is not JSON") from None
        except ValueError as error:
            # A number or business id the domain refuses. The class only:
            # its text repeats the value.
            raise UnreadableMessageError(
                f"Invalid value: {type(error).__name__}"
            ) from None

        async with self._unit_of_work() as use_cases:
            if isinstance(command, UpsertAgentFromBusinessCommand):
                await use_cases.upsert.execute(command)
            else:
                await use_cases.deactivate.execute(command)
