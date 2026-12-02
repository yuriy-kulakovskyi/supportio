"""Use case: score sample questions against an agent's knowledge base.

The scores are raw -- no floor, no margin -- because they are what the
knowledge-search floor is set from. Raises a `CallRoutingError` when the
number does not route to an agent.
"""

from dataclasses import dataclass

from src.application.services.call_routing_service import CallRoutingService
from src.application.services.knowledge_service import KnowledgeService
from src.domain.errors.routing import BusinessNotAssignedError
from src.domain.value_objects.phone import E164Number


@dataclass(frozen=True, slots=True)
class CalibrateKnowledgeFloorQuery:
    number: E164Number
    # Questions the knowledge base SHOULD answer, and ones it should NOT.
    on_topic: list[str]
    off_topic: list[str]


@dataclass(frozen=True, slots=True)
class CalibrationScores:
    # (question, top similarity) in the order the questions were given.
    on_topic: list[tuple[str, float]]
    off_topic: list[tuple[str, float]]


class CalibrateKnowledgeFloorUseCase:
    def __init__(
        self, call_routing: CallRoutingService, knowledge: KnowledgeService
    ) -> None:
        self._call_routing = call_routing
        self._knowledge = knowledge

    async def execute(self, query: CalibrateKnowledgeFloorQuery) -> CalibrationScores:
        agent_id = await self._call_routing.resolve_agent_id(query.number)
        # Scored over exactly what a live call of this agent searches.
        try:
            business_id = await self._call_routing.resolve_business_id(agent_id)
        except BusinessNotAssignedError:
            business_id = None

        async def score(questions: list[str]) -> list[tuple[str, float]]:
            return [
                (
                    q,
                    await self._knowledge.top_similarity(
                        agent_id=agent_id, business_id=business_id, query=q
                    ),
                )
                for q in questions
            ]

        return CalibrationScores(
            on_topic=await score(query.on_topic),
            off_topic=await score(query.off_topic),
        )
