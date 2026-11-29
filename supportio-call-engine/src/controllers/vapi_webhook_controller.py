"""Vapi webhook endpoint.

Parses the Vapi payload, hands it to the use case, and shapes the reply.
No tool logic, no persistence, no routing decisions live here.
"""

import logging

from fastapi import APIRouter

from src.application.handlers import (
    END_OF_CALL_EVENT,
    TOOL_CALLS_EVENT,
    VapiWebhookPayload,
    record_end_of_call,
    to_command,
    to_response,
)
from src.infrastructure.dependencies import (
    CallRoutingServiceDep,
    ExtractBottlenecksUseCaseDep,
    HandleToolCallsUseCaseDep,
    RecordCallUseCaseDep,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/vapi", tags=["vapi"])


@router.post("/webhook")
async def handle_vapi_webhook(
    payload: VapiWebhookPayload,
    use_case: HandleToolCallsUseCaseDep,
    record_call: RecordCallUseCaseDep,
    call_routing: CallRoutingServiceDep,
    extract_bottlenecks: ExtractBottlenecksUseCaseDep,
):
    message = payload.message

    if message.type == TOOL_CALLS_EVENT:
        outcomes = await use_case.execute(to_command(message))
        return {"results": [to_response(outcome) for outcome in outcomes]}

    if message.type == END_OF_CALL_EVENT:
        return await record_end_of_call(
            message, record_call, call_routing, extract_bottlenecks
        )

    # Ignore other events (status-update, transcript, ...) with a 200 OK
    logger.info("Ignoring Vapi event: %s", message.type)
    return {"status": "ignored"}
