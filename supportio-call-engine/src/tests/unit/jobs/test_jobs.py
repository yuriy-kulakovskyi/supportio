"""The worker's jobs, over real services and fake storage."""

import json
import uuid
from datetime import UTC, datetime

import pytest

from src.application.jobs import (
    ExtractBottlenecksJob,
    JobRegistry,
    LearnCallerProfileJob,
)
from src.domain.entities.call import Call
from src.domain.entities.outbox_message import (
    JOB_EXTRACT_BOTTLENECKS,
    JOB_LEARN_CALLER_PROFILE,
)
from src.domain.errors.outbox import (
    InvalidMessagePayloadError,
    UnknownMessageTypeError,
)
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import (
    FakeBottleneckRepository,
    FakeCallerProfileRepository,
    FakeCallRepository,
    FakeLLMProvider,
)
from src.tests.fakes.clock import NOW
from src.tests.fakes.services import (
    call_history_service,
    caller_profile_service,
    resolved_case_service,
)

AGENT = uuid.uuid4()
CALLER = E164Number("+380509998877")
ENDED_AT = datetime(2026, 12, 1, 12, 5, tzinfo=UTC)
ONE_CASE = json.dumps(
    {"cases": [{"problem": "Refund is late", "resolution": "Reissued the refund"}]}
)


def stored_call(**overrides) -> Call:
    fields = {
        "agent_id": AGENT,
        "vapi_call_id": "vapi-1",
        "caller_number": CALLER,
        "transcript": "User: Hi, I'm Yuri. My refund is late. AI: Reissued it.",
        "summary": "Refund reissued.",
        "ended_at": ENDED_AT,
    }
    return Call(created_at=NOW, **(fields | overrides))


class ExtractWorld:
    def __init__(self, *calls: Call, replies: tuple[str, ...] = (ONE_CASE,)) -> None:
        self.calls = FakeCallRepository(list(calls))
        self.bottlenecks = FakeBottleneckRepository()
        self.llm = FakeLLMProvider(list(replies))
        self.job = ExtractBottlenecksJob(
            call_history_service(self.calls),
            resolved_case_service(self.bottlenecks, self.llm),
        )


async def test_extraction_reads_the_stored_call_and_learns_for_its_business():
    call = stored_call()
    world = ExtractWorld(call)

    outcome = await world.job.run({"call_id": str(call.id), "business_id": "acme"})

    assert outcome.summary == "learned 1 resolved case(s)"
    [case] = world.bottlenecks.bottlenecks
    assert (case.call_id, case.agent_id, case.business_id) == (
        call.id,
        AGENT,
        BusinessSlug("acme"),
    )
    assert case.occurred_at == ENDED_AT
    # The summary, as on the webhook path before: it is what the model reads.
    assert world.llm.prompts[0][1] == "Refund reissued."


@pytest.mark.parametrize("business", [None, "", "Not A Valid Slug!!"])
async def test_extraction_without_a_usable_business_learns_in_the_agents_scope(
    business,
):
    call = stored_call()
    world = ExtractWorld(call)

    await world.job.run({"call_id": str(call.id), "business_id": business})

    assert [b.business_id for b in world.bottlenecks.bottlenecks] == [None]


async def test_extraction_reports_an_unusable_model_reply_without_failing():
    call = stored_call()
    world = ExtractWorld(call, replies=("not json",))

    outcome = await world.job.run({"call_id": str(call.id)})

    assert outcome.summary == "the model returned non-JSON; nothing learned"
    assert world.bottlenecks.bottlenecks == []


async def test_extraction_for_a_call_that_no_longer_exists_is_done_not_an_error():
    world = ExtractWorld(replies=())

    outcome = await world.job.run({"call_id": str(uuid.uuid4())})

    assert "no longer exists" in outcome.summary
    assert world.llm.prompts == []


async def test_a_failing_model_raises_so_the_message_is_retried():
    call = stored_call()
    world = ExtractWorld(call, replies=())

    with pytest.raises(AssertionError):
        await world.job.run({"call_id": str(call.id)})


async def test_a_payload_without_a_call_id_is_a_permanent_error():
    with pytest.raises(InvalidMessagePayloadError):
        await ExtractWorld().job.run({"call_id": "nope"})


class ProfileWorld:
    def __init__(self, *calls: Call, names: tuple[str, ...] = ()) -> None:
        self.calls = FakeCallRepository(list(calls))
        self.profiles = FakeCallerProfileRepository()
        self.llm = FakeLLMProvider(list(names))
        self.job = LearnCallerProfileJob(
            call_history_service(self.calls),
            caller_profile_service(self.profiles, self.llm),
        )


async def test_profile_learning_reads_the_name_from_the_stored_transcript():
    call = stored_call()
    world = ProfileWorld(call, names=('{"name": "Yuri"}',))

    outcome = await world.job.run({"call_id": str(call.id), "agent_id": str(AGENT)})

    assert outcome.summary == "updated the caller profile"
    assert "Yuri" not in outcome.summary
    [profile] = world.profiles.profiles.values()
    assert (profile.agent_id, profile.caller_number, profile.name) == (
        AGENT,
        CALLER,
        "Yuri",
    )
    assert world.llm.prompts[0][1] == call.transcript


async def test_profile_learning_that_finds_nothing_new_writes_nothing():
    call = stored_call()
    world = ProfileWorld(call, names=('{"name": null}',))

    outcome = await world.job.run({"call_id": str(call.id)})

    assert outcome.summary == "nothing new about the caller"
    assert world.profiles.profiles == {}


async def test_profile_learning_skips_a_call_without_a_caller_or_one_gone():
    anonymous = stored_call(caller_number=None)
    world = ProfileWorld(anonymous)

    no_caller = await world.job.run({"call_id": str(anonymous.id)})
    gone = await world.job.run({"call_id": str(uuid.uuid4())})

    assert "withheld" in no_caller.summary
    assert "no longer exists" in gone.summary
    assert world.llm.prompts == []


def test_the_registry_finds_jobs_by_type_and_refuses_unknown_ones():
    extract, profile = ExtractWorld().job, ProfileWorld().job
    registry = JobRegistry([extract, profile])

    assert registry.get(JOB_EXTRACT_BOTTLENECKS) is extract
    assert registry.get(JOB_LEARN_CALLER_PROFILE) is profile
    with pytest.raises(UnknownMessageTypeError):
        registry.get("mystery")
