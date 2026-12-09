"""The parts of a Vapi webhook payload this service reads."""

from datetime import datetime
from typing import Any

from pydantic import BaseModel

TOOL_CALLS_EVENT = "tool-calls"
END_OF_CALL_EVENT = "end-of-call-report"
# Sent to the number's server at the start of an inbound call when the number
# has no assistant of its own: the reply names the assistant, or refuses.
ASSISTANT_REQUEST_EVENT = "assistant-request"


class FunctionCall(BaseModel):
    name: str
    arguments: dict[str, Any] | str


class ToolCall(BaseModel):
    id: str
    function: FunctionCall


class VapiPhoneNumber(BaseModel):
    number: str | None = None


class VapiCustomer(BaseModel):
    number: str | None = None


class VapiAssistant(BaseModel):
    id: str | None = None


class VapiCall(BaseModel):
    id: str | None = None
    assistantId: str | None = None
    phoneNumber: VapiPhoneNumber | None = None
    customer: VapiCustomer | None = None


class VapiArtifact(BaseModel):
    transcript: str | None = None


class VapiAnalysis(BaseModel):
    summary: str | None = None


class VapiMessage(BaseModel):
    type: str
    toolCalls: list[ToolCall] = []
    call: VapiCall | None = None
    phoneNumber: VapiPhoneNumber | None = None
    customer: VapiCustomer | None = None
    # Vapi names the assistant either here or as `call.assistantId`.
    assistant: VapiAssistant | None = None

    # end-of-call-report. Vapi has moved these around between versions, so
    # both the nested and the flat spellings are accepted.
    artifact: VapiArtifact | None = None
    analysis: VapiAnalysis | None = None
    transcript: str | None = None
    summary: str | None = None
    startedAt: datetime | None = None
    endedAt: datetime | None = None
    # Why the call ended, e.g. "customer-ended-call" or "silence-timed-out".
    endedReason: str | None = None


class VapiWebhookPayload(BaseModel):
    message: VapiMessage
