import pytest

from src.domain.entities.call import Call
from src.domain.entities.knowledge import Knowledge
from src.domain.value_objects.phone import E164Number
from src.infrastructure.db.repositories import (
    SqlAlchemyCallRepository,
    SqlAlchemyKnowledgeRepository,
)
from src.tests.fakes import embedding_at
from src.tests.fakes.clock import NOW
from src.tests.integration.helpers import saved_agent

CALLER = E164Number("+380509998877")
OTHER_CALLER = E164Number("+380631112233")


async def test_call_round_trips_and_resaving_updates_in_place(session):
    agent = await saved_agent(session)
    repository = SqlAlchemyCallRepository(session)
    call = await repository.save(
        Call(
            created_at=NOW,
            agent_id=agent.id,
            vapi_call_id="call-1",
            caller_number=CALLER,
            summary="Refund is late",
            embedding=embedding_at(0.9),
        )
    )

    call.summary = "Refund was reissued"
    await repository.save(call)
    loaded = await repository.get_by_vapi_call_id("call-1")

    assert loaded is not None
    assert loaded.id == call.id
    assert loaded.caller_number == CALLER
    assert loaded.summary == "Refund was reissued"
    assert loaded.embedding is not None


async def test_caller_search_is_scoped_ordered_and_skips_unembedded_calls(session):
    agent = await saved_agent(session)
    other_agent = await saved_agent(session)
    repository = SqlAlchemyCallRepository(session)
    for vapi_id, agent_id, caller, similarity in [
        ("close", agent.id, CALLER, 0.95),
        ("far", agent.id, CALLER, 0.6),
        ("other caller", agent.id, OTHER_CALLER, 0.99),
        ("other agent", other_agent.id, CALLER, 0.99),
    ]:
        await repository.save(
            Call(
                created_at=NOW,
                agent_id=agent_id,
                vapi_call_id=vapi_id,
                caller_number=caller,
                embedding=embedding_at(similarity),
            )
        )
    await repository.save(
        Call(
            created_at=NOW,
            agent_id=agent.id,
            vapi_call_id="no embedding",
            caller_number=CALLER,
        )
    )

    matches = await repository.search_for_caller(agent.id, CALLER, embedding_at(1.0))

    assert [m.call.vapi_call_id for m in matches] == ["close", "far"]
    assert matches[0].similarity == pytest.approx(0.95, abs=1e-4)


async def test_knowledge_search_is_scoped_to_the_agent_and_ordered(session):
    agent = await saved_agent(session)
    other_agent = await saved_agent(session)
    repository = SqlAlchemyKnowledgeRepository(session)
    await repository.save_many(
        [
            Knowledge(
                created_at=NOW,
                agent_id=agent.id,
                content="far",
                embedding=embedding_at(0.6),
            ),
            Knowledge(
                created_at=NOW,
                agent_id=agent.id,
                content="close",
                embedding=embedding_at(0.9),
            ),
            Knowledge(
                created_at=NOW,
                agent_id=other_agent.id,
                content="foreign",
                embedding=embedding_at(1.0),
            ),
        ]
    )

    matches = await repository.search(
        business_id=None, agent_id=agent.id, query_embedding=embedding_at(1.0)
    )

    assert [m.knowledge.content for m in matches] == ["close", "far"]
