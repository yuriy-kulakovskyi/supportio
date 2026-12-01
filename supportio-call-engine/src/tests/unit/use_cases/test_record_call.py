import uuid
from datetime import timedelta

from src.application.use_cases.record_call import RecordCallCommand, RecordCallUseCase
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import FakeCallRepository, FakeEmbeddingProvider
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.services import call_history_service

CALLER = E164Number("+380509998877")


def make_use_case(
    clock: FixedClock | None = None,
) -> tuple[RecordCallUseCase, FakeCallRepository, FakeEmbeddingProvider]:
    calls = FakeCallRepository()
    provider = FakeEmbeddingProvider()
    use_case = RecordCallUseCase(call_history_service(calls, provider, clock))
    return use_case, calls, provider


def command(**overrides) -> RecordCallCommand:
    fields = {
        "agent_id": uuid.uuid4(),
        "vapi_call_id": "call-1",
        "caller_number": CALLER,
        "transcript": "Caller asked about a late refund.",
    }
    return RecordCallCommand(**(fields | overrides))


async def test_saves_a_recallable_call_with_an_embedding():
    use_case, calls, _ = make_use_case()

    call = await use_case.execute(command())

    assert call.embedding is not None
    assert calls.calls[call.id] is call


async def test_redelivered_report_keeps_the_same_row():
    use_case, calls, _ = make_use_case()
    first = await use_case.execute(command())

    second = await use_case.execute(command(transcript="Updated transcript."))

    assert second.id == first.id
    assert len(calls.calls) == 1
    assert calls.calls[first.id].transcript == "Updated transcript."


async def test_call_without_caller_is_stored_but_not_embedded():
    use_case, calls, provider = make_use_case()

    call = await use_case.execute(command(caller_number=None))

    assert call.embedding is None
    assert call.id in calls.calls
    assert provider.document_texts == []


async def test_call_without_any_text_is_stored_but_not_embedded():
    use_case, calls, provider = make_use_case()

    call = await use_case.execute(command(transcript="   ", summary=None))

    assert call.embedding is None
    assert call.id in calls.calls
    assert provider.document_texts == []


async def test_embeds_the_summary_rather_than_the_full_transcript():
    use_case, _, provider = make_use_case()

    await use_case.execute(
        command(transcript="Very long transcript ...", summary="Refund is late.")
    )

    assert provider.document_texts == ["Refund is late."]


async def test_new_call_is_stamped_by_the_clock():
    use_case, _, _ = make_use_case(clock=FixedClock(NOW))

    call = await use_case.execute(command())

    assert call.created_at == NOW


async def test_redelivered_report_keeps_when_the_call_was_first_seen():
    clock = FixedClock(NOW)
    use_case, _, _ = make_use_case(clock=clock)
    await use_case.execute(command())
    clock.advance(timedelta(minutes=5))

    call = await use_case.execute(command(transcript="Updated transcript."))

    assert call.created_at == NOW
