import json
import uuid

from src.application.services.embedding_service import EmbeddingService
from src.application.use_cases.extract_bottlenecks import (
    MAX_CASES,
    MAX_FIELD_CHARS,
    ExtractBottlenecksCommand,
    ExtractBottlenecksUseCase,
)
from src.domain.value_objects.business import BusinessSlug
from src.tests.fakes import (
    FakeBottleneckRepository,
    FakeEmbeddingProvider,
    FakeLLMProvider,
)

ACME = BusinessSlug("acme")
ONE_CASE = json.dumps(
    {"cases": [{"problem": "Refund is late", "resolution": "Reissued the refund"}]}
)


def make_use_case(
    *replies: str,
) -> tuple[ExtractBottlenecksUseCase, FakeBottleneckRepository, FakeLLMProvider]:
    repository = FakeBottleneckRepository()
    llm = FakeLLMProvider(list(replies))
    use_case = ExtractBottlenecksUseCase(
        repository, EmbeddingService(FakeEmbeddingProvider()), llm
    )
    return use_case, repository, llm


def command(**overrides) -> ExtractBottlenecksCommand:
    fields = {
        "agent_id": uuid.uuid4(),
        "call_id": uuid.uuid4(),
        "transcript": "Caller's refund was late; agent reissued it.",
        "business_id": ACME,
    }
    return ExtractBottlenecksCommand(**(fields | overrides))


async def test_valid_reply_is_saved_with_scope_and_provenance():
    use_case, repository, _ = make_use_case(ONE_CASE)
    cmd = command()

    learned = await use_case.execute(cmd)

    assert len(learned) == 1
    case = learned[0]
    assert (case.problem, case.resolution) == ("Refund is late", "Reissued the refund")
    assert case.agent_id == cmd.agent_id
    assert case.business_id == ACME
    assert case.call_id == cmd.call_id
    assert case.embedding is not None
    assert repository.bottlenecks == learned


async def test_sends_the_summary_to_the_llm_when_there_is_one():
    use_case, _, llm = make_use_case(ONE_CASE)

    await use_case.execute(command(transcript="Long transcript", summary="Short summary"))

    assert llm.prompts[0][1] == "Short summary"


async def test_empty_call_never_reaches_the_llm():
    use_case, repository, llm = make_use_case()

    learned = await use_case.execute(command(transcript="  ", summary=None))

    assert learned == []
    assert llm.prompts == []
    assert repository.bottlenecks == []


async def test_malformed_replies_save_nothing_and_do_not_raise():
    for reply in ["not json", "[1, 2]", '{"cases": "nope"}', "{}"]:
        use_case, repository, _ = make_use_case(reply)

        learned = await use_case.execute(command())

        assert learned == [], reply
        assert repository.bottlenecks == [], reply


async def test_skips_incomplete_entries():
    reply = json.dumps(
        {
            "cases": [
                "not an object",
                {"problem": "No resolution"},
                {"problem": "  ", "resolution": "Blank problem"},
                {"problem": "Refund is late", "resolution": "Reissued the refund"},
            ]
        }
    )
    use_case, _, _ = make_use_case(reply)

    learned = await use_case.execute(command())

    assert [c.problem for c in learned] == ["Refund is late"]


async def test_caps_the_number_of_cases_and_the_field_length():
    cases = [{"problem": f"P{i}" + "x" * 3000, "resolution": "R"} for i in range(5)]
    use_case, _, _ = make_use_case(json.dumps({"cases": cases}))

    learned = await use_case.execute(command())

    assert len(learned) == MAX_CASES
    assert all(len(c.problem) == MAX_FIELD_CHARS for c in learned)


async def test_rerun_for_the_same_call_replaces_instead_of_duplicating():
    two_cases = json.dumps(
        {
            "cases": [
                {"problem": "Refund is late", "resolution": "Reissued"},
                {"problem": "Card declined", "resolution": "Retried"},
            ]
        }
    )
    use_case, repository, _ = make_use_case(two_cases, ONE_CASE)
    cmd = command()

    await use_case.execute(cmd)
    await use_case.execute(cmd)

    assert [b.problem for b in repository.bottlenecks] == ["Refund is late"]
