import uuid
from dataclasses import replace
from datetime import UTC, datetime, timedelta

import pytest
from sqlalchemy.exc import IntegrityError

from src.domain.entities.bottleneck import Bottleneck
from src.domain.value_objects.business import BusinessSlug
from src.infrastructure.db.repositories import SqlAlchemyBottleneckRepository
from src.tests.fakes import embedding_at
from src.tests.fakes.clock import NOW
from src.tests.integration.helpers import saved_agent, saved_call

ACME = BusinessSlug("acme")
GLOBEX = BusinessSlug("globex")


def case(
    agent_id: uuid.UUID,
    business_id: BusinessSlug | None,
    problem: str,
    similarity: float = 0.9,
    occurred_at: datetime | None = None,
) -> Bottleneck:
    return Bottleneck(
        created_at=NOW,
        agent_id=agent_id,
        business_id=business_id,
        problem=problem,
        resolution="Fixed it.",
        embedding=embedding_at(similarity),
        occurred_at=occurred_at,
    )


async def test_business_scope_covers_teammates_and_own_unassigned_rows(session):
    me = await saved_agent(session, ACME)
    teammate = await saved_agent(session, ACME)
    stranger = await saved_agent(session, GLOBEX)
    loner = await saved_agent(session)
    repository = SqlAlchemyBottleneckRepository(session)
    await repository.save_many(
        [
            case(me.id, ACME, "mine"),
            case(teammate.id, ACME, "teammate's"),
            case(me.id, None, "mine, learned before I had a business"),
            case(stranger.id, GLOBEX, "globex"),
            case(loner.id, None, "unrelated agent's"),
        ]
    )

    visible = await repository.list_for_business(business_id=ACME, agent_id=me.id)

    assert {b.problem for b in visible} == {
        "mine",
        "teammate's",
        "mine, learned before I had a business",
    }


async def test_without_a_business_only_the_agents_own_rows_are_visible(session):
    me = await saved_agent(session)
    other = await saved_agent(session)
    repository = SqlAlchemyBottleneckRepository(session)
    await repository.save_many(
        [case(me.id, None, "mine"), case(other.id, None, "theirs")]
    )

    visible = await repository.list_for_business(business_id=None, agent_id=me.id)

    assert [b.problem for b in visible] == ["mine"]


async def test_search_orders_by_cosine_similarity_within_scope(session):
    me = await saved_agent(session, ACME)
    stranger = await saved_agent(session, GLOBEX)
    repository = SqlAlchemyBottleneckRepository(session)
    await repository.save_many(
        [
            case(me.id, ACME, "close", similarity=0.95),
            case(me.id, ACME, "far", similarity=0.5),
            case(stranger.id, GLOBEX, "closest but foreign", similarity=0.99),
        ]
    )

    matches = await repository.search(
        business_id=ACME, agent_id=me.id, query_embedding=embedding_at(1.0)
    )

    assert [m.bottleneck.problem for m in matches] == ["close", "far"]
    assert matches[0].similarity == pytest.approx(0.95, abs=1e-4)


async def test_listing_is_newest_first(session):
    me = await saved_agent(session)
    repository = SqlAlchemyBottleneckRepository(session)
    now = datetime.now(UTC)
    await repository.save_many(
        [
            case(me.id, None, "old", occurred_at=now - timedelta(days=2)),
            case(me.id, None, "new", occurred_at=now),
            case(me.id, None, "undated"),
        ]
    )

    listed = await repository.list_for_agent(me.id)

    assert [b.problem for b in listed] == ["new", "old", "undated"]


async def test_replace_for_call_swaps_the_calls_rows(session):
    me = await saved_agent(session)
    repository = SqlAlchemyBottleneckRepository(session)
    call_id = (await saved_call(session, me.id)).id
    first = case(me.id, None, "first delivery")
    first.call_id = call_id
    await repository.replace_for_call(call_id, [first])
    second = case(me.id, None, "second delivery")
    second.call_id = call_id

    await repository.replace_for_call(call_id, [second])

    assert [b.problem for b in await repository.list_for_agent(me.id)] == [
        "second delivery"
    ]


async def test_failed_replace_keeps_what_was_learned_before(session):
    me = await saved_agent(session)
    repository = SqlAlchemyBottleneckRepository(session)
    call_id = (await saved_call(session, me.id)).id
    learned = case(me.id, None, "learned first")
    learned.call_id = call_id
    await repository.replace_for_call(call_id, [learned])
    # An agent that does not exist violates the foreign key mid-replace.
    broken = case(uuid.uuid4(), None, "breaks the insert")
    broken.call_id = call_id

    with pytest.raises(IntegrityError):
        await repository.replace_for_call(call_id, [broken])

    assert [b.problem for b in await repository.list_for_agent(me.id)] == [
        "learned first"
    ]


async def test_delete_removes_one_case_of_that_business_only(session):
    agent = await saved_agent(session, ACME)
    stranger = await saved_agent(session, GLOBEX)
    repository = SqlAlchemyBottleneckRepository(session)
    [doomed, _, theirs] = await repository.save_many(
        [
            case(agent.id, ACME, "doomed"),
            case(agent.id, ACME, "kept"),
            case(stranger.id, GLOBEX, "theirs"),
        ]
    )

    assert await repository.delete(doomed.id, ACME)
    assert not await repository.delete(doomed.id, ACME)
    assert not await repository.delete(theirs.id, ACME)

    remaining = await repository.list_for_agent(agent.id)
    assert [b.problem for b in remaining] == ["kept"]
    assert [b.problem for b in await repository.list_for_agent(stranger.id)] == [
        "theirs"
    ]


async def test_list_for_call_returns_what_that_call_taught(session):
    agent = await saved_agent(session, ACME)
    call, other = (
        await saved_call(session, agent.id),
        await saved_call(session, agent.id),
    )
    repository = SqlAlchemyBottleneckRepository(session)
    first, second, _ = await repository.save_many(
        [
            replace(case(agent.id, ACME, "first"), call_id=call.id),
            replace(
                case(agent.id, ACME, "second"),
                call_id=call.id,
                created_at=NOW + timedelta(seconds=1),
            ),
            replace(case(agent.id, ACME, "another call's"), call_id=other.id),
        ]
    )

    assert [b.id for b in await repository.list_for_call(call.id)] == [
        first.id,
        second.id,
    ]
