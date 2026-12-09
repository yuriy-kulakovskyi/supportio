from datetime import UTC, datetime

from src.application.use_cases.handle_tool_calls import ToolCallOutcome
from src.application.use_cases.record_end_of_call import EndOfCallOutcome
from src.application.use_cases.route_inbound_call import RouteDecision
from src.controllers.vapi.mapping import (
    to_end_of_call_command,
    to_end_of_call_response,
    to_route_command,
    to_route_response,
    to_tool_calls_command,
    to_tool_calls_response,
)
from src.controllers.vapi.payload import VapiWebhookPayload

DIALLED = "+380671234567"
CALLER = "+380509998877"


def message(**fields):
    return VapiWebhookPayload.model_validate({"message": fields}).message


def test_tool_calls_take_numbers_from_the_call_and_decode_string_arguments():
    command = to_tool_calls_command(
        message(
            type="tool-calls",
            call={
                "id": "c1",
                "phoneNumber": {"number": DIALLED},
                "customer": {"number": CALLER},
            },
            toolCalls=[
                {"id": "a", "function": {"name": "t", "arguments": {"query": "q"}}},
                {"id": "b", "function": {"name": "t", "arguments": '{"query": "r"}'}},
                {"id": "c", "function": {"name": "t", "arguments": "{not json"}},
                {"id": "d", "function": {"name": "t", "arguments": "[1]"}},
            ],
        )
    )

    assert (command.dialled_number, command.caller_number) == (DIALLED, CALLER)
    assert [
        (c.call_id, c.arguments, c.arguments_unparseable) for c in command.tool_calls
    ] == [
        ("a", {"query": "q"}, False),
        ("b", {"query": "r"}, False),
        ("c", {}, True),
        # Valid JSON of the wrong shape is quietly empty, as it always was.
        ("d", {}, False),
    ]


def test_top_level_numbers_win_over_the_call_ones():
    command = to_tool_calls_command(
        message(
            type="tool-calls",
            phoneNumber={"number": DIALLED},
            customer={"number": CALLER},
            call={"phoneNumber": {"number": "+1"}, "customer": {"number": "+2"}},
        )
    )

    assert (command.dialled_number, command.caller_number) == (DIALLED, CALLER)


def test_tool_call_outcomes_become_results_or_errors():
    assert to_tool_calls_response(
        [
            ToolCallOutcome("a", result="yes"),
            ToolCallOutcome("b", error="no"),
            ToolCallOutcome("c"),
        ]
    ) == {
        "results": [
            {"toolCallId": "a", "result": "yes"},
            {"toolCallId": "b", "error": "no"},
            {"toolCallId": "c", "result": ""},
        ]
    }


def test_end_of_call_prefers_the_nested_transcript_and_summary():
    started = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)
    ended = datetime(2026, 12, 1, 12, 5, tzinfo=UTC)

    command = to_end_of_call_command(
        message(
            type="end-of-call-report",
            call={"id": "c1", "phoneNumber": {"number": DIALLED}},
            customer={"number": CALLER},
            artifact={"transcript": "nested transcript"},
            analysis={"summary": "nested summary"},
            transcript="flat transcript",
            summary="flat summary",
            startedAt=started.isoformat(),
            endedAt=ended.isoformat(),
            endedReason="customer-ended-call",
        )
    )

    assert command.vapi_call_id == "c1"
    assert (command.dialled_number, command.caller_number) == (DIALLED, CALLER)
    assert (command.transcript, command.summary) == (
        "nested transcript",
        "nested summary",
    )
    assert (command.started_at, command.ended_at) == (started, ended)
    assert command.ended_reason == "customer-ended-call"


def test_end_of_call_falls_back_to_the_flat_spellings():
    command = to_end_of_call_command(
        message(type="end-of-call-report", transcript="flat", summary="short")
    )

    assert (command.transcript, command.summary) == ("flat", "short")
    assert (command.vapi_call_id, command.dialled_number) == (None, None)


def test_end_of_call_without_any_transcript_is_empty_not_none():
    command = to_end_of_call_command(message(type="end-of-call-report"))

    assert (command.transcript, command.summary) == ("", None)


def test_end_of_call_reply_is_the_status():
    assert to_end_of_call_response(EndOfCallOutcome("recorded")) == {
        "status": "recorded"
    }


def test_an_assistant_request_names_both_numbers():
    payload = VapiWebhookPayload.model_validate(
        {
            "message": {
                "type": "assistant-request",
                "phoneNumber": {"number": "+12624042960"},
                "customer": {"number": "+380509998877"},
            }
        }
    )

    command = to_route_command(payload.message)

    assert (command.dialled_number, command.caller_number) == (
        "+12624042960",
        "+380509998877",
    )


def test_a_route_reply_names_the_assistant_or_the_spoken_refusal():
    assert to_route_response(RouteDecision(assistant_id="asst-1")) == {
        "assistantId": "asst-1"
    }
    assert to_route_response(RouteDecision(refusal="Sorry.")) == {"error": "Sorry."}
