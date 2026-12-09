"""Vapi webhook endpoint.

Parses the Vapi payload, hands it to the use case for its event, and shapes
the reply. No tool logic, no persistence, no routing decisions live here.

This is also where a request is observed: its log context is scoped and its
metrics recorded here, at the edge, so the use cases know of neither.
"""

from typing import Any

from fastapi import APIRouter

from src.application.use_cases.handle_tool_calls import HandleToolCallsUseCase
from src.application.use_cases.record_end_of_call import (
    STATUS_IGNORED,
    RecordEndOfCallUseCase,
)
from src.controllers.vapi.auth import AuthenticatedWebhook
from src.controllers.vapi.mapping import (
    to_end_of_call_command,
    to_end_of_call_response,
    to_route_command,
    to_route_response,
    to_tool_calls_command,
    to_tool_calls_response,
    vapi_call_id,
)
from src.controllers.vapi.payload import (
    ASSISTANT_REQUEST_EVENT,
    END_OF_CALL_EVENT,
    TOOL_CALLS_EVENT,
    VapiMessage,
    VapiWebhookPayload,
)
from src.infrastructure.dependencies import (
    HandleToolCallsUseCaseDep,
    LogContextDep,
    RecordEndOfCallUseCaseDep,
    RouteInboundCallUseCaseDep,
)
from src.infrastructure.metrics import observe_webhook
from src.infrastructure.metrics.metrics import (
    WEBHOOK_STATUS_OK,
    WEBHOOK_STATUS_REFUSED,
)

router = APIRouter(prefix="/vapi", tags=["vapi"])


# Authenticated before the body is handled at all; see `auth.py`.
@router.post("/webhook", dependencies=[AuthenticatedWebhook])
async def handle_vapi_webhook(
    payload: VapiWebhookPayload,
    handle_tool_calls: HandleToolCallsUseCaseDep,
    record_end_of_call: RecordEndOfCallUseCaseDep,
    route_inbound_call: RouteInboundCallUseCaseDep,
    log_context: LogContextDep,
):
    message = payload.message

    with (
        log_context.request_scope(vapi_call_id(message)),
        observe_webhook(message.type) as observation,
    ):
        if message.type == ASSISTANT_REQUEST_EVENT:
            decision = await route_inbound_call.execute(to_route_command(message))
            observation.status = (
                WEBHOOK_STATUS_OK if decision.assistant_id else WEBHOOK_STATUS_REFUSED
            )
            return to_route_response(decision)

        reply = await _dispatch(message, handle_tool_calls, record_end_of_call)
        # Only the handful of statuses this service itself replies with
        # ("recorded", "ignored"), so the label stays as small as the code
        # that produces it. A tool-calls reply has no status: it is "ok".
        observation.status = reply.get("status", WEBHOOK_STATUS_OK)
        return reply


async def _dispatch(
    message: VapiMessage,
    handle_tool_calls: HandleToolCallsUseCase,
    record_end_of_call: RecordEndOfCallUseCase,
) -> dict[str, Any]:
    if message.type == TOOL_CALLS_EVENT:
        outcomes = await handle_tool_calls.execute(to_tool_calls_command(message))
        return to_tool_calls_response(outcomes)

    if message.type == END_OF_CALL_EVENT:
        outcome = await record_end_of_call.execute(to_end_of_call_command(message))
        return to_end_of_call_response(outcome)

    # Other events (status-update, transcript, ...) get a 200 OK; the
    # "ignored" status on the request metric is the record of them.
    return {"status": STATUS_IGNORED}
