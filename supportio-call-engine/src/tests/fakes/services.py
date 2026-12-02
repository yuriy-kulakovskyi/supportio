"""Real services over fake repositories and providers.

Use-case tests go through these rather than faking the services, so the
rules the services own (floors, embedding, stamping) are exercised exactly
as in production.
"""

from src.application.services.agent_service import AgentService
from src.application.services.call_history_service import CallHistoryService
from src.application.services.call_routing_service import CallRoutingService
from src.application.services.caller_profile_service import CallerProfileService
from src.application.services.embedding_service import EmbeddingService
from src.application.services.knowledge_service import KnowledgeService
from src.application.services.outbox_service import OutboxService
from src.application.services.phone_number_service import PhoneNumberService
from src.application.services.resolved_case_service import ResolvedCaseService
from src.infrastructure.repositories.agent_repository import AgentRepository
from src.infrastructure.repositories.bottleneck_repository import BottleneckRepository
from src.infrastructure.repositories.call_repository import CallRepository
from src.infrastructure.repositories.caller_profile_repository import (
    CallerProfileRepository,
)
from src.infrastructure.repositories.knowledge_repository import KnowledgeRepository
from src.infrastructure.repositories.outbox_repository import OutboxRepository
from src.infrastructure.repositories.phone_number_repository import (
    PhoneNumberRepository,
)
from src.tests.fakes.clock import FixedClock
from src.tests.fakes.locks import FakeLocks
from src.tests.fakes.providers import FakeEmbeddingProvider, FakeLLMProvider
from src.tests.fakes.repositories import (
    FakeAgentRepository,
    FakeBottleneckRepository,
    FakeCallerProfileRepository,
    FakeCallRepository,
    FakeKnowledgeRepository,
    FakeOutboxRepository,
    FakePhoneNumberRepository,
)
from src.tests.fakes.transactions import FakeTransactions


def _embeddings(provider: FakeEmbeddingProvider | None) -> EmbeddingService:
    return EmbeddingService(provider or FakeEmbeddingProvider())


def call_routing_service(
    numbers: PhoneNumberRepository | None = None,
    agents: AgentRepository | None = None,
) -> CallRoutingService:
    return CallRoutingService(
        numbers or FakePhoneNumberRepository(), agents or FakeAgentRepository()
    )


def agent_service(
    agents: AgentRepository | None = None,
    clock: FixedClock | None = None,
    locks: FakeLocks | None = None,
) -> AgentService:
    return AgentService(
        agents or FakeAgentRepository(), clock or FixedClock(), locks or FakeLocks()
    )


def phone_number_service(
    numbers: PhoneNumberRepository | None = None, clock: FixedClock | None = None
) -> PhoneNumberService:
    return PhoneNumberService(
        numbers or FakePhoneNumberRepository(), clock or FixedClock()
    )


def knowledge_service(
    repository: KnowledgeRepository | None = None,
    provider: FakeEmbeddingProvider | None = None,
    clock: FixedClock | None = None,
) -> KnowledgeService:
    return KnowledgeService(
        repository or FakeKnowledgeRepository(),
        _embeddings(provider),
        clock or FixedClock(),
    )


def call_history_service(
    repository: CallRepository | None = None,
    provider: FakeEmbeddingProvider | None = None,
    clock: FixedClock | None = None,
) -> CallHistoryService:
    return CallHistoryService(
        repository or FakeCallRepository(),
        _embeddings(provider),
        clock or FixedClock(),
    )


def resolved_case_service(
    repository: BottleneckRepository | None = None,
    llm: FakeLLMProvider | None = None,
    provider: FakeEmbeddingProvider | None = None,
    clock: FixedClock | None = None,
) -> ResolvedCaseService:
    return ResolvedCaseService(
        repository or FakeBottleneckRepository(),
        _embeddings(provider),
        llm or FakeLLMProvider(),
        clock or FixedClock(),
    )


# A model that never finds a name: the default for tests that are not about
# caller profiles, so the profile step stays out of their way.
NO_NAME = '{"name": null}'


def caller_profile_service(
    repository: CallerProfileRepository | None = None,
    llm: FakeLLMProvider | None = None,
    clock: FixedClock | None = None,
) -> CallerProfileService:
    return CallerProfileService(
        repository or FakeCallerProfileRepository(),
        llm or FakeLLMProvider([NO_NAME] * 10),
        clock or FixedClock(),
    )


def outbox_service(
    repository: OutboxRepository | None = None,
    clock: FixedClock | None = None,
    transactions: FakeTransactions | None = None,
    *,
    max_attempts: int = 8,
) -> OutboxService:
    return OutboxService(
        repository or FakeOutboxRepository(),
        clock or FixedClock(),
        transactions or FakeTransactions(),
        max_attempts=max_attempts,
    )
