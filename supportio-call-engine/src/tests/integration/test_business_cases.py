"""Resolved cases entered by a business, next to those learned on calls."""

import uuid

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from src.domain.entities.bottleneck import SOURCE_BUSINESS, Bottleneck
from src.domain.value_objects.business import BusinessSlug
from src.infrastructure.db.repositories import SqlAlchemyBottleneckRepository
from src.tests.fakes import embedding_at
from src.tests.fakes.clock import NOW
from src.tests.integration.helpers import saved_agent

ACME = BusinessSlug("acme")
GLOBEX = BusinessSlug("globex")


def learned(agent_id: uuid.UUID, business_id: BusinessSlug | None, problem: str):
    return Bottleneck(
        created_at=NOW,
        agent_id=agent_id,
        business_id=business_id,
        problem=problem,
        resolution="Fixed on the call.",
        embedding=embedding_at(0.9),
    )


def entered(business_id: BusinessSlug, problem: str) -> Bottleneck:
    return Bottleneck(
        created_at=NOW,
        business_id=business_id,
        source=SOURCE_BUSINESS,
        problem=problem,
        resolution="From the business.",
        embedding=embedding_at(0.9),
    )


async def problems(repository, agent_id, business_id) -> set[str]:
    rows = await repository.list_for_business(
        business_id=business_id, agent_id=agent_id
    )
    return {b.problem for b in rows}


async def test_replacing_business_cases_leaves_call_learned_ones_alone(session):
    agent = await saved_agent(session, ACME)
    repository = SqlAlchemyBottleneckRepository(session)
    await repository.save_many([learned(agent.id, ACME, "learned on a call")])
    await repository.replace_business_cases(ACME, [entered(ACME, "old entry")])
    await repository.replace_business_cases(GLOBEX, [entered(GLOBEX, "globex entry")])

    await repository.replace_business_cases(ACME, [entered(ACME, "new entry")])

    assert await problems(repository, agent.id, ACME) == {
        "learned on a call",
        "new entry",
    }
    stranger = await saved_agent(session, GLOBEX)
    assert await problems(repository, stranger.id, GLOBEX) == {"globex entry"}


async def test_business_cases_are_visible_to_every_agent_of_the_business(session):
    first = await saved_agent(session, ACME)
    second = await saved_agent(session, ACME)
    repository = SqlAlchemyBottleneckRepository(session)

    stored = await repository.replace_business_cases(ACME, [entered(ACME, "entry")])

    assert stored[0].agent_id is None
    assert await problems(repository, first.id, ACME) == {"entry"}
    assert await problems(repository, second.id, ACME) == {"entry"}
    matches = await repository.search(
        business_id=ACME, agent_id=second.id, query_embedding=embedding_at(1.0)
    )
    assert [m.bottleneck.problem for m in matches] == ["entry"]


async def test_replace_refuses_cases_of_another_kind_or_business(session):
    agent = await saved_agent(session, ACME)
    repository = SqlAlchemyBottleneckRepository(session)

    with pytest.raises(ValueError):
        await repository.replace_business_cases(ACME, [learned(agent.id, ACME, "x")])
    with pytest.raises(ValueError):
        await repository.replace_business_cases(ACME, [entered(GLOBEX, "x")])


INSERT = (
    "INSERT INTO bottlenecks (id, agent_id, business_id, source, problem,"
    " resolution, embedding, embedding_model, extra, created_at, updated_at)"
    " VALUES (gen_random_uuid(), :agent_id, :business_id, :source, 'p', 'r',"
    " '[1,0,0]', 'm', '{}', now(), now())"
)


@pytest.mark.parametrize(
    ("with_agent", "business_id", "source", "constraint"),
    [
        (False, "acme", "call", "ck_bottlenecks_call_source_has_agent"),
        (True, None, "business", "ck_bottlenecks_business_source_has_business"),
        (True, "acme", "guess", "ck_bottlenecks_source_known"),
    ],
)
async def test_the_constraints_reject_invalid_rows(
    session, with_agent, business_id, source, constraint
):
    agent = await saved_agent(session, ACME)

    with pytest.raises(IntegrityError, match=constraint):
        async with session.begin_nested():
            await session.execute(
                text(INSERT),
                {
                    "agent_id": agent.id if with_agent else None,
                    "business_id": business_id,
                    "source": source,
                },
            )
