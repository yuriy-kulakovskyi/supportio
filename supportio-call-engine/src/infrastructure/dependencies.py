"""Composition root: wires adapters into use cases for FastAPI."""

from functools import lru_cache
from typing import Annotated

from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from src.application.ports.embedding_provider import EmbeddingProvider
from src.application.services.call_routing_service import CallRoutingService
from src.application.services.embedding_service import EmbeddingService
from src.application.tools.registry import ToolRegistry
from src.application.tools.search_call_history_tool import SearchCallHistoryTool
from src.application.tools.search_knowledge_tool import SearchKnowledgeTool
from src.application.tools.search_resolved_cases_tool import SearchResolvedCasesTool
from src.application.use_cases.extract_bottlenecks import ExtractBottlenecksUseCase
from src.application.use_cases.handle_tool_calls import HandleToolCallsUseCase
from src.application.use_cases.ingest_knowledge import IngestKnowledgeUseCase
from src.application.use_cases.list_agent_bottlenecks import (
    ListAgentBottlenecksUseCase,
)
from src.application.use_cases.list_business_bottlenecks import (
    ListBusinessBottlenecksUseCase,
)
from src.application.use_cases.record_call import RecordCallUseCase
from src.application.use_cases.search_call_history import SearchCallHistoryUseCase
from src.application.use_cases.search_knowledge import SearchKnowledgeUseCase
from src.application.use_cases.search_resolved_cases import (
    SearchResolvedCasesUseCase,
)
from src.domain.repositories.agent_repository import AgentRepository
from src.domain.repositories.bottleneck_repository import BottleneckRepository
from src.domain.repositories.call_repository import CallRepository
from src.domain.repositories.knowledge_repository import KnowledgeRepository
from src.domain.repositories.phone_number_repository import PhoneNumberRepository
from src.infrastructure.db.repositories import (
    SqlAlchemyAgentRepository,
    SqlAlchemyBottleneckRepository,
    SqlAlchemyCallRepository,
    SqlAlchemyKnowledgeRepository,
    SqlAlchemyPhoneNumberRepository,
)
from src.infrastructure.db.session import get_session
from src.infrastructure.embeddings import SentenceTransformerEmbeddingProvider
from src.infrastructure.llm import GroqLLMProvider

SessionDep = Annotated[AsyncSession, Depends(get_session)]


# --- repositories -----------------------------------------------------------

def get_agent_repository(session: SessionDep) -> AgentRepository:
    return SqlAlchemyAgentRepository(session)


def get_phone_number_repository(session: SessionDep) -> PhoneNumberRepository:
    return SqlAlchemyPhoneNumberRepository(session)


def get_knowledge_repository(session: SessionDep) -> KnowledgeRepository:
    return SqlAlchemyKnowledgeRepository(session)


def get_call_repository(session: SessionDep) -> CallRepository:
    return SqlAlchemyCallRepository(session)


def get_bottleneck_repository(session: SessionDep) -> BottleneckRepository:
    return SqlAlchemyBottleneckRepository(session)


AgentRepositoryDep = Annotated[AgentRepository, Depends(get_agent_repository)]
PhoneNumberRepositoryDep = Annotated[
    PhoneNumberRepository, Depends(get_phone_number_repository)
]
KnowledgeRepositoryDep = Annotated[
    KnowledgeRepository, Depends(get_knowledge_repository)
]
CallRepositoryDep = Annotated[CallRepository, Depends(get_call_repository)]
BottleneckRepositoryDep = Annotated[
    BottleneckRepository, Depends(get_bottleneck_repository)
]


# --- services ---------------------------------------------------------------

@lru_cache
def get_embedding_provider() -> SentenceTransformerEmbeddingProvider:
    """One model instance per process: the weights are ~1 GB of RAM."""
    return SentenceTransformerEmbeddingProvider()


@lru_cache
def get_embedding_service() -> EmbeddingService:
    return EmbeddingService(get_embedding_provider())


@lru_cache
def get_llm_provider() -> GroqLLMProvider:
    """One client per process, as with the embedding provider."""
    return GroqLLMProvider()


def get_call_routing_service(
    phone_numbers: PhoneNumberRepositoryDep,
    agents: AgentRepositoryDep,
) -> CallRoutingService:
    return CallRoutingService(phone_numbers, agents)


EmbeddingProviderDep = Annotated[
    EmbeddingProvider, Depends(get_embedding_provider)
]
EmbeddingServiceDep = Annotated[EmbeddingService, Depends(get_embedding_service)]
LLMProviderDep = Annotated[GroqLLMProvider, Depends(get_llm_provider)]
CallRoutingServiceDep = Annotated[
    CallRoutingService, Depends(get_call_routing_service)
]


# --- use cases --------------------------------------------------------------

def get_search_knowledge_use_case(
    repository: KnowledgeRepositoryDep,
    embeddings: EmbeddingServiceDep,
) -> SearchKnowledgeUseCase:
    return SearchKnowledgeUseCase(repository, embeddings)


def get_ingest_knowledge_use_case(
    repository: KnowledgeRepositoryDep,
    embeddings: EmbeddingServiceDep,
) -> IngestKnowledgeUseCase:
    return IngestKnowledgeUseCase(repository, embeddings)


def get_search_call_history_use_case(
    repository: CallRepositoryDep,
    embeddings: EmbeddingServiceDep,
) -> SearchCallHistoryUseCase:
    return SearchCallHistoryUseCase(repository, embeddings)


def get_record_call_use_case(
    repository: CallRepositoryDep,
    embeddings: EmbeddingServiceDep,
) -> RecordCallUseCase:
    return RecordCallUseCase(repository, embeddings)


def get_extract_bottlenecks_use_case(
    repository: BottleneckRepositoryDep,
    embeddings: EmbeddingServiceDep,
    llm: LLMProviderDep,
) -> ExtractBottlenecksUseCase:
    return ExtractBottlenecksUseCase(repository, embeddings, llm)


def get_search_resolved_cases_use_case(
    repository: BottleneckRepositoryDep,
    embeddings: EmbeddingServiceDep,
) -> SearchResolvedCasesUseCase:
    return SearchResolvedCasesUseCase(repository, embeddings)


def get_list_agent_bottlenecks_use_case(
    repository: BottleneckRepositoryDep,
) -> ListAgentBottlenecksUseCase:
    return ListAgentBottlenecksUseCase(repository)


def get_list_business_bottlenecks_use_case(
    repository: BottleneckRepositoryDep,
) -> ListBusinessBottlenecksUseCase:
    return ListBusinessBottlenecksUseCase(repository)


SearchCallHistoryUseCaseDep = Annotated[
    SearchCallHistoryUseCase, Depends(get_search_call_history_use_case)
]
RecordCallUseCaseDep = Annotated[
    RecordCallUseCase, Depends(get_record_call_use_case)
]
SearchKnowledgeUseCaseDep = Annotated[
    SearchKnowledgeUseCase, Depends(get_search_knowledge_use_case)
]
IngestKnowledgeUseCaseDep = Annotated[
    IngestKnowledgeUseCase, Depends(get_ingest_knowledge_use_case)
]
ExtractBottlenecksUseCaseDep = Annotated[
    ExtractBottlenecksUseCase, Depends(get_extract_bottlenecks_use_case)
]
SearchResolvedCasesUseCaseDep = Annotated[
    SearchResolvedCasesUseCase, Depends(get_search_resolved_cases_use_case)
]
ListAgentBottlenecksUseCaseDep = Annotated[
    ListAgentBottlenecksUseCase, Depends(get_list_agent_bottlenecks_use_case)
]
# Nothing consumes this yet -- bottlenecks are tool- and CLI-only -- but the
# asymmetry is the kind of thing that gets missed when an endpoint arrives.
ListBusinessBottlenecksUseCaseDep = Annotated[
    ListBusinessBottlenecksUseCase, Depends(get_list_business_bottlenecks_use_case)
]


# --- tools ------------------------------------------------------------------

def get_tool_registry(
    knowledge: SearchKnowledgeUseCaseDep,
    call_history: SearchCallHistoryUseCaseDep,
    resolved_cases: SearchResolvedCasesUseCaseDep,
) -> ToolRegistry:
    return ToolRegistry(
        [
            SearchKnowledgeTool(knowledge),
            SearchCallHistoryTool(call_history),
            SearchResolvedCasesTool(resolved_cases),
        ]
    )


ToolRegistryDep = Annotated[ToolRegistry, Depends(get_tool_registry)]


def get_handle_tool_calls_use_case(
    tools: ToolRegistryDep,
    call_routing: CallRoutingServiceDep,
) -> HandleToolCallsUseCase:
    return HandleToolCallsUseCase(tools, call_routing)


HandleToolCallsUseCaseDep = Annotated[
    HandleToolCallsUseCase, Depends(get_handle_tool_calls_use_case)
]
