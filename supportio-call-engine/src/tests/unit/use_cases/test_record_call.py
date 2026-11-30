import uuid

from src.application.services.embedding_service import EmbeddingService
from src.application.use_cases.record_call import RecordCallCommand, RecordCallUseCase
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import FakeCallRepository, FakeEmbeddingProvider

CALLER = E164Number("+380509998877")


def make_use_case() -> tuple[
    RecordCallUseCase, FakeCallRepository, FakeEmbeddingProvider
]:
    calls = FakeCallRepository()
    provider = FakeEmbeddingProvider()
    return RecordCallUseCase(calls, EmbeddingService(provider)), calls, provider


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
