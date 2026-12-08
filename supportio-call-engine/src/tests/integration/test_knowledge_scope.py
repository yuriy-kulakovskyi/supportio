"""Knowledge shared across a business, against real Postgres."""

import uuid

import pytest
from sqlalchemy import select, text
from sqlalchemy.exc import IntegrityError

from src.domain.entities.knowledge import Knowledge
from src.domain.value_objects.business import BusinessSlug
from src.infrastructure.db.models.knowledge import KnowledgeModel
from src.infrastructure.db.repositories import (
    SqlAlchemyAgentRepository,
    SqlAlchemyKnowledgeRepository,
)
from src.tests.fakes import embedding_at
from src.tests.fakes.clock import NOW
from src.tests.integration.helpers import saved_agent

ACME = BusinessSlug("acme")
GLOBEX = BusinessSlug("globex")


def chunk(
    content: str,
    *,
    agent_id: uuid.UUID | None = None,
    business_id: BusinessSlug | None = None,
    similarity: float = 0.9,
) -> Knowledge:
    return Knowledge(
        created_at=NOW,
        agent_id=agent_id,
        business_id=business_id,
        content=content,
        embedding=embedding_at(similarity),
    )


async def visible_to(repository, agent_id, business_id) -> set[str]:
    matches = await repository.search(
        business_id=business_id,
        agent_id=agent_id,
        query_embedding=embedding_at(1.0),
        limit=50,
    )
    return {m.knowledge.content for m in matches}


async def test_an_agent_sees_its_business_and_its_own_rows_but_no_one_elses(session):
    me = await saved_agent(session, ACME)
    teammate = await saved_agent(session, ACME)
    stranger = await saved_agent(session, GLOBEX)
    repository = SqlAlchemyKnowledgeRepository(session)
    await repository.save_many(
        [
            chunk("loaded by a teammate", agent_id=teammate.id, business_id=ACME),
            chunk("business-wide", business_id=ACME),
            chunk("my own", agent_id=me.id),
            chunk("a teammate's own", agent_id=teammate.id),
            chunk("globex's", agent_id=stranger.id, business_id=GLOBEX),
        ]
    )

    assert await visible_to(repository, me.id, ACME) == {
        "loaded by a teammate",
        "business-wide",
        "my own",
    }


async def test_without_a_business_only_the_agents_own_rows_are_visible(session):
    me = await saved_agent(session)
    other = await saved_agent(session)
    repository = SqlAlchemyKnowledgeRepository(session)
    await repository.save_many(
        [
            chunk("mine", agent_id=me.id),
            chunk("theirs", agent_id=other.id),
            chunk("acme's", business_id=ACME),
        ]
    )

    assert await visible_to(repository, me.id, None) == {"mine"}


async def test_replace_for_business_swaps_only_that_business(session):
    me = await saved_agent(session, ACME)
    repository = SqlAlchemyKnowledgeRepository(session)
    await repository.save_many(
        [
            chunk("old acme", business_id=ACME),
            chunk("my own", agent_id=me.id),
            chunk("globex's", business_id=GLOBEX),
        ]
    )

    await repository.replace_for_business(ACME, [chunk("new acme", business_id=ACME)])

    assert await visible_to(repository, me.id, ACME) == {"new acme", "my own"}
    contents = await session.scalars(select(KnowledgeModel.content))
    assert set(contents) == {"new acme", "my own", "globex's"}


async def test_failed_replace_for_business_keeps_the_old_rows(session):
    me = await saved_agent(session, ACME)
    repository = SqlAlchemyKnowledgeRepository(session)
    await repository.save_many([chunk("old acme", business_id=ACME)])
    # An agent that does not exist violates the foreign key mid-replace.
    broken = chunk("breaks the insert", agent_id=uuid.uuid4(), business_id=ACME)

    with pytest.raises(IntegrityError):
        await repository.replace_for_business(ACME, [broken])

    assert await visible_to(repository, me.id, ACME) == {"old acme"}


async def test_replace_for_agent_leaves_its_business_knowledge_alone(session):
    me = await saved_agent(session, ACME)
    repository = SqlAlchemyKnowledgeRepository(session)
    await repository.save_many(
        [
            chunk("old own", agent_id=me.id),
            chunk("acme's", agent_id=me.id, business_id=ACME),
        ]
    )

    await repository.replace_for_agent(me.id, [chunk("new own", agent_id=me.id)])

    assert await visible_to(repository, me.id, ACME) == {"new own", "acme's"}


async def test_deleting_an_agent_keeps_business_rows_and_drops_its_own(session):
    agent = await saved_agent(session, ACME)
    repository = SqlAlchemyKnowledgeRepository(session)
    business_row, own_row = await repository.save_many(
        [
            chunk("acme's", agent_id=agent.id, business_id=ACME),
            chunk("its own", agent_id=agent.id),
        ]
    )

    await SqlAlchemyAgentRepository(session).delete(agent.id)
    session.expire_all()

    survivor = await repository.get(business_row.id)
    assert survivor is not None
    assert (survivor.business_id, survivor.agent_id) == (ACME, None)
    assert await repository.get(own_row.id) is None


async def test_a_row_without_any_owner_is_rejected(session):
    with pytest.raises(IntegrityError, match="ck_knowledge_has_owner"):
        async with session.begin_nested():
            await session.execute(
                text(
                    "INSERT INTO knowledge (id, content, content_hash, embedding,"
                    " embedding_model, chunk_index, extra, created_at, updated_at)"
                    " VALUES (gen_random_uuid(), 'orphan', 'h', '[1,0,0]', 'm', 0,"
                    " '{}', now(), now())"
                )
            )
