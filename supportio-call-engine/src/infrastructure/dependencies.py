"""Composition root: wires adapters into services, and services into use cases.

Two entry points share it. FastAPI resolves the `*Dep` aliases per request;
the CLIs call the `build_*` functions with a session they own. Both build
the same graph, so a CLI exercises exactly what a live call does.
"""

from dataclasses import dataclass
from datetime import timedelta
from functools import lru_cache
from typing import Annotated

import boto3
from fastapi import Depends
from sqlalchemy.ext.asyncio import AsyncSession

from src.application.events import CallRecordedEventBuilder, EventBuilderRegistry
from src.application.jobs import (
    ExtractBottlenecksJob,
    JobRegistry,
    LearnCallerProfileJob,
)
from src.application.ports.clock import Clock
from src.application.ports.document_store import DocumentStore
from src.application.ports.embedding_provider import EmbeddingProvider
from src.application.ports.event_publisher import EventPublisher
from src.application.ports.llm_provider import LLMProvider
from src.application.ports.locks import Locks
from src.application.ports.log_context import LogContext
from src.application.ports.transactions import Transactions
from src.application.services.agent_service import AgentService
from src.application.services.call_history_service import CallHistoryService
from src.application.services.call_routing_service import CallRoutingService
from src.application.services.caller_profile_service import CallerProfileService
from src.application.services.chunking_service import ChunkingService
from src.application.services.embedding_service import EmbeddingService
from src.application.services.event_service import EventService
from src.application.services.knowledge_service import KnowledgeService
from src.application.services.knowledge_snapshot_service import (
    KnowledgeSnapshotService,
)
from src.application.services.outbox_service import OutboxService
from src.application.services.phone_number_service import PhoneNumberService
from src.application.services.resolved_case_service import ResolvedCaseService
from src.application.tools.base import Tool
from src.application.tools.registry import ToolRegistry
from src.application.tools.search_call_history_tool import SearchCallHistoryTool
from src.application.tools.search_knowledge_tool import SearchKnowledgeTool
from src.application.tools.search_resolved_cases_tool import SearchResolvedCasesTool
from src.application.use_cases.authenticate_webhook import (
    AuthenticateWebhookUseCase,
)
from src.application.use_cases.calibrate_knowledge_floor import (
    CalibrateKnowledgeFloorUseCase,
)
from src.application.use_cases.claim_outbox_batch import ClaimOutboxBatchUseCase
from src.application.use_cases.deactivate_agent import DeactivateAgentUseCase
from src.application.use_cases.delete_resolved_case import DeleteResolvedCaseUseCase
from src.application.use_cases.get_outbox_stats import GetOutboxStatsUseCase
from src.application.use_cases.handle_tool_calls import HandleToolCallsUseCase
from src.application.use_cases.ingest_knowledge import IngestKnowledgeUseCase
from src.application.use_cases.list_agent_bottlenecks import (
    ListAgentBottlenecksUseCase,
)
from src.application.use_cases.list_business_bottlenecks import (
    ListBusinessBottlenecksUseCase,
)
from src.application.use_cases.list_outbox_messages import ListOutboxMessagesUseCase
from src.application.use_cases.process_outbox_message import (
    ProcessOutboxMessageUseCase,
)
from src.application.use_cases.record_end_of_call import RecordEndOfCallUseCase
from src.application.use_cases.register_agent import RegisterAgentUseCase
from src.application.use_cases.release_outbox_messages import (
    ReleaseOutboxMessagesUseCase,
)
from src.application.use_cases.replace_business_knowledge import (
    ReplaceBusinessKnowledgeUseCase,
)
from src.application.use_cases.resolve_agent_by_number import (
    ResolveAgentByNumberUseCase,
)
from src.application.use_cases.retry_outbox_message import RetryOutboxMessageUseCase
from src.application.use_cases.route_inbound_call import RouteInboundCallUseCase
from src.application.use_cases.search_knowledge import SearchKnowledgeUseCase
from src.application.use_cases.upsert_agent_from_business import (
    UpsertAgentFromBusinessUseCase,
)
from src.config import settings
from src.infrastructure.clock import SystemClock
from src.infrastructure.db.repositories import (
    SqlAlchemyAgentRepository,
    SqlAlchemyBottleneckRepository,
    SqlAlchemyCallerProfileRepository,
    SqlAlchemyCallRepository,
    SqlAlchemyKnowledgeRepository,
    SqlAlchemyKnowledgeSnapshotRepository,
    SqlAlchemyOutboxRepository,
    SqlAlchemyPhoneNumberRepository,
)
from src.infrastructure.db.session import get_session
from src.infrastructure.db.transactions import SqlAlchemyTransactions
from src.infrastructure.embeddings import SentenceTransformerEmbeddingProvider
from src.infrastructure.llm import GroqLLMProvider
from src.infrastructure.locks import PostgresAdvisoryLocks
from src.infrastructure.log_context import ContextVarLogContext
from src.infrastructure.messaging import LoggingEventPublisher, SqsEventPublisher
from src.infrastructure.metered import MeteredEmbeddingProvider, MeteredTool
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
from src.infrastructure.storage.s3_document_store import S3DocumentStore

SessionDep = Annotated[AsyncSession, Depends(get_session)]


# --- process-wide adapters ----------------------------------------------------


@lru_cache
def get_embedding_provider() -> EmbeddingProvider:
    """One model instance per process: the weights are ~1 GB of RAM."""
    return MeteredEmbeddingProvider(SentenceTransformerEmbeddingProvider())


@lru_cache
def get_embedding_service() -> EmbeddingService:
    return EmbeddingService(get_embedding_provider())


@lru_cache
def get_document_store() -> DocumentStore:
    """The portal's knowledge bucket, read with the supportio-engine user's
    credentials (the standard AWS variables)."""
    if not settings.s3_knowledge_bucket or not settings.aws_region:
        raise RuntimeError(
            "S3_KNOWLEDGE_BUCKET and AWS_REGION are required to read knowledge"
        )
    return S3DocumentStore(
        boto3.client("s3", region_name=settings.aws_region),
        settings.s3_knowledge_bucket,
    )


@lru_cache
def get_clock() -> Clock:
    return SystemClock()


@lru_cache
def get_llm_provider() -> GroqLLMProvider:
    """One client per process, as with the embedding provider."""
    return GroqLLMProvider()


@lru_cache
def get_log_context() -> LogContext:
    """Stateless itself -- the values live in the request's context -- so one
    instance serves every request."""
    return ContextVarLogContext()


EmbeddingProviderDep = Annotated[EmbeddingProvider, Depends(get_embedding_provider)]
EmbeddingServiceDep = Annotated[EmbeddingService, Depends(get_embedding_service)]


@lru_cache
def get_event_publisher() -> EventPublisher:
    """The portal's queue when SQS_OUTBOUND_QUEUE_URL is set; otherwise
    events are only logged, so development works without AWS."""
    if not settings.sqs_outbound_queue_url:
        return LoggingEventPublisher()
    if not settings.aws_region:
        raise RuntimeError("AWS_REGION is required to send to SQS_OUTBOUND_QUEUE_URL")
    return SqsEventPublisher(
        boto3.client("sqs", region_name=settings.aws_region),
        settings.sqs_outbound_queue_url,
    )


LLMProviderDep = Annotated[LLMProvider, Depends(get_llm_provider)]
ClockDep = Annotated[Clock, Depends(get_clock)]
LogContextDep = Annotated[LogContext, Depends(get_log_context)]


# --- repositories (per request) -----------------------------------------------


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


def get_caller_profile_repository(session: SessionDep) -> CallerProfileRepository:
    return SqlAlchemyCallerProfileRepository(session)


def get_outbox_repository(session: SessionDep) -> OutboxRepository:
    return SqlAlchemyOutboxRepository(session)


def get_transactions(session: SessionDep) -> Transactions:
    return SqlAlchemyTransactions(session)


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
CallerProfileRepositoryDep = Annotated[
    CallerProfileRepository, Depends(get_caller_profile_repository)
]
OutboxRepositoryDep = Annotated[OutboxRepository, Depends(get_outbox_repository)]
TransactionsDep = Annotated[Transactions, Depends(get_transactions)]


# --- services (per request) ---------------------------------------------------


def get_call_routing_service(
    phone_numbers: PhoneNumberRepositoryDep, agents: AgentRepositoryDep
) -> CallRoutingService:
    return CallRoutingService(phone_numbers, agents)


def get_locks(session: SessionDep) -> Locks:
    return PostgresAdvisoryLocks(session)


LocksDep = Annotated[Locks, Depends(get_locks)]


def get_agent_service(
    agents: AgentRepositoryDep, clock: ClockDep, locks: LocksDep
) -> AgentService:
    return AgentService(agents, clock, locks)


def get_phone_number_service(
    phone_numbers: PhoneNumberRepositoryDep, clock: ClockDep
) -> PhoneNumberService:
    return PhoneNumberService(phone_numbers, clock)


def get_knowledge_service(
    repository: KnowledgeRepositoryDep,
    embeddings: EmbeddingServiceDep,
    clock: ClockDep,
) -> KnowledgeService:
    return KnowledgeService(repository, embeddings, clock)


def get_call_history_service(
    repository: CallRepositoryDep,
    embeddings: EmbeddingServiceDep,
    clock: ClockDep,
) -> CallHistoryService:
    return CallHistoryService(repository, embeddings, clock)


def get_resolved_case_service(
    repository: BottleneckRepositoryDep,
    embeddings: EmbeddingServiceDep,
    llm: LLMProviderDep,
    clock: ClockDep,
) -> ResolvedCaseService:
    return ResolvedCaseService(repository, embeddings, llm, clock)


def get_caller_profile_service(
    repository: CallerProfileRepositoryDep, llm: LLMProviderDep, clock: ClockDep
) -> CallerProfileService:
    return CallerProfileService(repository, llm, clock)


def _outbox_service(
    repository: OutboxRepository, clock: Clock, transactions: Transactions
) -> OutboxService:
    return OutboxService(
        repository,
        clock,
        transactions,
        max_attempts=settings.outbox_max_attempts,
        lease=timedelta(seconds=settings.worker_lease_seconds),
    )


def get_outbox_service(
    repository: OutboxRepositoryDep, clock: ClockDep, transactions: TransactionsDep
) -> OutboxService:
    return _outbox_service(repository, clock, transactions)


CallRoutingServiceDep = Annotated[CallRoutingService, Depends(get_call_routing_service)]
AgentServiceDep = Annotated[AgentService, Depends(get_agent_service)]
PhoneNumberServiceDep = Annotated[PhoneNumberService, Depends(get_phone_number_service)]
KnowledgeServiceDep = Annotated[KnowledgeService, Depends(get_knowledge_service)]
CallHistoryServiceDep = Annotated[CallHistoryService, Depends(get_call_history_service)]
ResolvedCaseServiceDep = Annotated[
    ResolvedCaseService, Depends(get_resolved_case_service)
]
CallerProfileServiceDep = Annotated[
    CallerProfileService, Depends(get_caller_profile_service)
]
OutboxServiceDep = Annotated[OutboxService, Depends(get_outbox_service)]


# --- tools --------------------------------------------------------------------


def _tools(
    knowledge: KnowledgeService,
    call_history: CallHistoryService,
    resolved_cases: ResolvedCaseService,
    caller_profiles: CallerProfileService,
    limit: int = 3,
) -> list[Tool]:
    return [
        SearchKnowledgeTool(knowledge, limit=limit),
        SearchCallHistoryTool(call_history, caller_profiles),
        SearchResolvedCasesTool(resolved_cases, limit=limit),
    ]


def get_tool_registry(
    knowledge: KnowledgeServiceDep,
    call_history: CallHistoryServiceDep,
    resolved_cases: ResolvedCaseServiceDep,
    caller_profiles: CallerProfileServiceDep,
) -> ToolRegistry:
    # Metered here, at assembly, so every tool Vapi can reach is measured
    # and no tool has to remember to measure itself.
    tools = _tools(knowledge, call_history, resolved_cases, caller_profiles)
    return ToolRegistry(MeteredTool(tool) for tool in tools)


ToolRegistryDep = Annotated[ToolRegistry, Depends(get_tool_registry)]


# --- use cases (per request) --------------------------------------------------


def get_handle_tool_calls_use_case(
    tools: ToolRegistryDep,
    call_routing: CallRoutingServiceDep,
    log_context: LogContextDep,
) -> HandleToolCallsUseCase:
    return HandleToolCallsUseCase(
        tools,
        call_routing,
        tool_timeout_seconds=settings.tool_timeout_seconds,
        log_context=log_context,
    )


def get_record_end_of_call_use_case(
    call_routing: CallRoutingServiceDep,
    call_history: CallHistoryServiceDep,
    outbox: OutboxServiceDep,
    log_context: LogContextDep,
) -> RecordEndOfCallUseCase:
    return RecordEndOfCallUseCase(
        call_routing,
        call_history,
        outbox,
        extraction_enabled=settings.bottleneck_extraction_enabled,
        caller_profile_enabled=settings.caller_profile_enabled,
        log_context=log_context,
    )


def get_route_inbound_call_use_case(
    call_routing: CallRoutingServiceDep,
    agents: AgentServiceDep,
    log_context: LogContextDep,
) -> RouteInboundCallUseCase:
    return RouteInboundCallUseCase(call_routing, agents, log_context)


def get_authenticate_webhook_use_case(
    agents: AgentServiceDep,
) -> AuthenticateWebhookUseCase:
    return AuthenticateWebhookUseCase(
        agents,
        enabled=settings.webhook_auth_enabled,
        routing_secret=(
            settings.vapi_routing_secret.get_secret_value()
            if settings.vapi_routing_secret
            else None
        ),
    )


AuthenticateWebhookUseCaseDep = Annotated[
    AuthenticateWebhookUseCase, Depends(get_authenticate_webhook_use_case)
]
HandleToolCallsUseCaseDep = Annotated[
    HandleToolCallsUseCase, Depends(get_handle_tool_calls_use_case)
]
RouteInboundCallUseCaseDep = Annotated[
    RouteInboundCallUseCase, Depends(get_route_inbound_call_use_case)
]
RecordEndOfCallUseCaseDep = Annotated[
    RecordEndOfCallUseCase, Depends(get_record_end_of_call_use_case)
]


# --- CLI composition ----------------------------------------------------------
# The CLIs own their session and have no request to scope logs to, so they
# get the same services over SQL repositories, without the log context and
# without the Prometheus wrappers (a short-lived process is never scraped).


@dataclass(frozen=True, slots=True)
class _Services:
    call_routing: CallRoutingService
    agents: AgentService
    phone_numbers: PhoneNumberService
    knowledge: KnowledgeService
    call_history: CallHistoryService
    resolved_cases: ResolvedCaseService
    caller_profiles: CallerProfileService
    outbox: OutboxService
    events: EventService


def _services(session: AsyncSession) -> _Services:
    agents = SqlAlchemyAgentRepository(session)
    phone_numbers = SqlAlchemyPhoneNumberRepository(session)
    embeddings = get_embedding_service()
    clock = get_clock()
    return _Services(
        call_routing=CallRoutingService(phone_numbers, agents),
        agents=AgentService(agents, clock, PostgresAdvisoryLocks(session)),
        phone_numbers=PhoneNumberService(phone_numbers, clock),
        knowledge=KnowledgeService(
            SqlAlchemyKnowledgeRepository(session), embeddings, clock
        ),
        call_history=CallHistoryService(
            SqlAlchemyCallRepository(session), embeddings, clock
        ),
        resolved_cases=ResolvedCaseService(
            SqlAlchemyBottleneckRepository(session),
            embeddings,
            get_llm_provider(),
            clock,
        ),
        caller_profiles=CallerProfileService(
            SqlAlchemyCallerProfileRepository(session), get_llm_provider(), clock
        ),
        outbox=_outbox_service(
            SqlAlchemyOutboxRepository(session),
            clock,
            SqlAlchemyTransactions(session),
        ),
        events=EventService(get_event_publisher()),
    )


def build_upsert_agent_from_business(
    session: AsyncSession,
) -> UpsertAgentFromBusinessUseCase:
    services = _services(session)
    return UpsertAgentFromBusinessUseCase(
        services.agents, services.phone_numbers, get_log_context()
    )


def build_replace_business_knowledge(
    session: AsyncSession,
) -> ReplaceBusinessKnowledgeUseCase:
    clock = get_clock()
    return ReplaceBusinessKnowledgeUseCase(
        _services(session).knowledge,
        KnowledgeSnapshotService(
            SqlAlchemyKnowledgeSnapshotRepository(session),
            get_document_store(),
            PostgresAdvisoryLocks(session),
            clock,
        ),
        ChunkingService(settings.knowledge_chunk_max_chars),
        get_log_context(),
        max_bytes=settings.knowledge_snapshot_max_bytes,
        max_chunks=settings.knowledge_snapshot_max_chunks,
    )


def build_deactivate_agent(session: AsyncSession) -> DeactivateAgentUseCase:
    services = _services(session)
    return DeactivateAgentUseCase(
        services.agents, services.phone_numbers, get_log_context()
    )


def build_delete_resolved_case(session: AsyncSession) -> DeleteResolvedCaseUseCase:
    return DeleteResolvedCaseUseCase(
        _services(session).resolved_cases, get_log_context()
    )


def build_register_agent(session: AsyncSession) -> RegisterAgentUseCase:
    services = _services(session)
    return RegisterAgentUseCase(services.agents, services.phone_numbers)


def build_resolve_agent_by_number(
    session: AsyncSession,
) -> ResolveAgentByNumberUseCase:
    services = _services(session)
    return ResolveAgentByNumberUseCase(services.call_routing, services.agents)


def build_ingest_knowledge(session: AsyncSession) -> IngestKnowledgeUseCase:
    return IngestKnowledgeUseCase(
        _services(session).knowledge,
        ChunkingService(settings.knowledge_chunk_max_chars),
    )


def build_search_knowledge(session: AsyncSession) -> SearchKnowledgeUseCase:
    return SearchKnowledgeUseCase(_services(session).knowledge)


def build_calibrate_knowledge_floor(
    session: AsyncSession,
) -> CalibrateKnowledgeFloorUseCase:
    services = _services(session)
    return CalibrateKnowledgeFloorUseCase(services.call_routing, services.knowledge)


def build_list_agent_bottlenecks(
    session: AsyncSession,
) -> ListAgentBottlenecksUseCase:
    return ListAgentBottlenecksUseCase(_services(session).resolved_cases)


def build_list_business_bottlenecks(
    session: AsyncSession,
) -> ListBusinessBottlenecksUseCase:
    return ListBusinessBottlenecksUseCase(_services(session).resolved_cases)


def build_handle_tool_calls(
    session: AsyncSession, tool_limit: int = 3
) -> HandleToolCallsUseCase:
    services = _services(session)
    tools = _tools(
        services.knowledge,
        services.call_history,
        services.resolved_cases,
        services.caller_profiles,
        limit=tool_limit,
    )
    return HandleToolCallsUseCase(
        ToolRegistry(tools),
        services.call_routing,
        tool_timeout_seconds=settings.tool_timeout_seconds,
    )


def build_record_end_of_call(session: AsyncSession) -> RecordEndOfCallUseCase:
    services = _services(session)
    return RecordEndOfCallUseCase(
        services.call_routing,
        services.call_history,
        services.outbox,
        extraction_enabled=settings.bottleneck_extraction_enabled,
        caller_profile_enabled=settings.caller_profile_enabled,
    )


# --- outbox: the worker and its admin CLI -------------------------------------
# The worker is an entry point like the CLIs: it owns one session per unit of
# work and builds what it needs for it here. Unlike the CLIs it does scope its
# logs, per message, so it gets the log context.


def _jobs(services: _Services) -> JobRegistry:
    return JobRegistry(
        [
            ExtractBottlenecksJob(services.call_history, services.resolved_cases),
            LearnCallerProfileJob(services.call_history, services.caller_profiles),
        ]
    )


def _event_builders(services: _Services) -> EventBuilderRegistry:
    return EventBuilderRegistry(
        [
            CallRecordedEventBuilder(
                services.call_history,
                services.agents,
                services.caller_profiles,
                services.resolved_cases,
            )
        ]
    )


def build_claim_outbox_batch(session: AsyncSession) -> ClaimOutboxBatchUseCase:
    return ClaimOutboxBatchUseCase(_services(session).outbox)


def build_process_outbox_message(
    session: AsyncSession,
) -> ProcessOutboxMessageUseCase:
    services = _services(session)
    return ProcessOutboxMessageUseCase(
        services.outbox,
        _jobs(services),
        _event_builders(services),
        services.events,
        log_context=get_log_context(),
    )


def build_release_outbox_messages(
    session: AsyncSession,
) -> ReleaseOutboxMessagesUseCase:
    return ReleaseOutboxMessagesUseCase(_services(session).outbox)


def build_get_outbox_stats(session: AsyncSession) -> GetOutboxStatsUseCase:
    return GetOutboxStatsUseCase(_services(session).outbox)


def build_list_outbox_messages(session: AsyncSession) -> ListOutboxMessagesUseCase:
    return ListOutboxMessagesUseCase(_services(session).outbox)


def build_retry_outbox_message(session: AsyncSession) -> RetryOutboxMessageUseCase:
    return RetryOutboxMessageUseCase(_services(session).outbox)
