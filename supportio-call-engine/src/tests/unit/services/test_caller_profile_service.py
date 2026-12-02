import uuid
from datetime import timedelta

import pytest

from src.domain.entities.caller_profile import CallerProfile
from src.domain.value_objects.phone import E164Number
from src.tests.fakes import FakeCallerProfileRepository, FakeLLMProvider
from src.tests.fakes.clock import NOW, FixedClock
from src.tests.fakes.services import caller_profile_service

CALLER = E164Number("+380509998877")
AGENT = uuid.uuid4()


async def learn(
    replies: list[str],
    transcript: str = "User: I'm Yuri.",
    repository: FakeCallerProfileRepository | None = None,
    clock: FixedClock | None = None,
):
    repository = repository or FakeCallerProfileRepository()
    llm = FakeLLMProvider(replies)
    profile = await caller_profile_service(repository, llm, clock).learn_from_call(
        agent_id=AGENT, caller_number=CALLER, transcript=transcript
    )
    return profile, repository, llm


async def test_a_stated_name_creates_the_profile():
    profile, repository, _ = await learn(['{"name": " Yuri "}'])

    assert profile is not None
    assert (profile.agent_id, profile.caller_number, profile.name) == (
        AGENT,
        CALLER,
        "Yuri",
    )
    assert profile.created_at == NOW
    assert list(repository.profiles.values()) == [profile]


@pytest.mark.parametrize(
    "reply", ['{"name": null}', '{"name": ""}', "not json", "[]", '{"name": 5}']
)
async def test_no_usable_name_writes_nothing(reply):
    profile, repository, _ = await learn([reply])

    assert profile is None
    assert repository.profiles == {}


async def test_an_empty_transcript_never_reaches_the_model():
    profile, _, llm = await learn([], transcript="   ")

    assert profile is None
    assert llm.prompts == []


async def test_a_new_name_replaces_the_old_one_and_keeps_created_at():
    existing = CallerProfile(
        agent_id=AGENT, caller_number=CALLER, name="Yura", created_at=NOW
    )
    repository = FakeCallerProfileRepository([existing])

    profile, _, _ = await learn(
        ['{"name": "Yuri"}'],
        repository=repository,
        clock=FixedClock(NOW + timedelta(days=1)),
    )

    assert profile is not None
    assert (profile.id, profile.name, profile.created_at) == (existing.id, "Yuri", NOW)


async def test_the_same_name_again_is_not_a_change():
    existing = CallerProfile(
        agent_id=AGENT, caller_number=CALLER, name="Yuri", created_at=NOW
    )

    profile, _, _ = await learn(
        ['{"name": "Yuri"}'], repository=FakeCallerProfileRepository([existing])
    )

    assert profile is None


async def test_only_the_head_of_a_long_transcript_is_sent():
    _, _, llm = await learn(['{"name": null}'], transcript="x" * 50_000)

    assert len(llm.prompts[0][1]) == 8000
