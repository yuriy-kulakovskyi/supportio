import json
import uuid

from src.application.services.resolved_case_service import (
    DEFAULT_MIN_SIMILARITY,
    EXTRACTION_PROMPT,
    ExtractionOutcome,
)
from src.domain.entities.bottleneck import Bottleneck
from src.domain.value_objects.business import BusinessSlug
from src.tests.fakes import FakeBottleneckRepository, FakeLLMProvider, embedding_at
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import resolved_case_service

ACME = BusinessSlug("acme")


def test_floor_is_unchanged():
    assert DEFAULT_MIN_SIMILARITY == 0.80


async def extract(reply: str, **overrides) -> ExtractionOutcome:
    fields = {
        "agent_id": uuid.uuid4(),
        "call_id": uuid.uuid4(),
        "transcript": "Caller's refund was late; agent reissued it.",
    }
    service = resolved_case_service(llm=FakeLLMProvider([reply]))
    return await service.extract(**(fields | overrides))


async def test_extract_sends_the_prompt_and_reports_what_it_learned():
    llm = FakeLLMProvider(
        [json.dumps({"cases": [{"problem": "Late refund", "resolution": "Reissued"}]})]
    )
    repository = FakeBottleneckRepository()

    outcome = await resolved_case_service(repository, llm).extract(
        agent_id=uuid.uuid4(),
        call_id=uuid.uuid4(),
        transcript="t",
        business_id=ACME,
    )

    assert llm.prompts == [(EXTRACTION_PROMPT, "t")]
    assert [b.problem for b in outcome.learned] == ["Late refund"]
    assert outcome.rejected_reply is None
    assert repository.bottlenecks == outcome.learned


async def test_extract_says_why_an_unusable_reply_was_dropped():
    assert (await extract("not json")).rejected_reply == "non-JSON"
    assert (await extract("[1, 2]")).rejected_reply == "a non-object"
    assert (await extract("{}")).rejected_reply == "no 'cases' list"


async def test_an_empty_but_valid_reply_is_not_a_rejection():
    outcome = await extract('{"cases": []}')

    assert outcome == ExtractionOutcome()


async def test_search_embeds_the_query_scopes_and_applies_the_floor():
    agent_id = uuid.uuid4()
    cases = [
        Bottleneck(
            created_at=NOW,
            agent_id=agent_id,
            business_id=ACME,
            problem=problem,
            resolution="Fixed it.",
            embedding=embedding_at(similarity),
        )
        for problem, similarity in [
            ("close", DEFAULT_MIN_SIMILARITY + 0.01),
            ("far", DEFAULT_MIN_SIMILARITY - 0.01),
        ]
    ]
    service = resolved_case_service(FakeBottleneckRepository(cases))

    matches = await service.search(business_id=ACME, agent_id=agent_id, query="q")

    assert [m.bottleneck.problem for m in matches] == ["close"]
