"""Translation between ORM rows and domain entities."""

from sqlalchemy import RowMapping

from src.domain.entities.agent import Agent
from src.domain.entities.bottleneck import Bottleneck
from src.domain.entities.call import Call
from src.domain.entities.caller_profile import CallerProfile
from src.domain.entities.knowledge import Knowledge
from src.domain.entities.knowledge_snapshot import KnowledgeSnapshot
from src.domain.entities.outbox_message import OutboxMessage
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.embedding import Embedding
from src.domain.value_objects.phone import E164Number
from src.infrastructure.db.models.agent import AgentModel
from src.infrastructure.db.models.bottleneck import BottleneckModel
from src.infrastructure.db.models.call import CallModel
from src.infrastructure.db.models.caller_profile import CallerProfileModel
from src.infrastructure.db.models.knowledge import KnowledgeModel
from src.infrastructure.db.models.knowledge_snapshot import KnowledgeSnapshotModel
from src.infrastructure.db.models.phone_number import PhoneNumberModel


def _business(raw: str | None) -> BusinessSlug | None:
    return BusinessSlug.parse(raw) if raw else None


def agent_to_entity(model: AgentModel) -> Agent:
    return Agent(
        id=model.id,
        name=model.name,
        description=model.description,
        vapi_assistant_id=model.vapi_assistant_id,
        business_id=_business(model.business_id),
        external_id=model.external_id,
        source_updated_at=model.source_updated_at,
        webhook_secret_hash=model.webhook_secret_hash,
        previous_webhook_secret_hash=model.previous_webhook_secret_hash,
        previous_secret_valid_until=model.previous_secret_valid_until,
        system_prompt=model.system_prompt,
        greeting=model.greeting,
        llm_model=model.llm_model,
        temperature=model.temperature,
        voice=model.voice,
        language=model.language,
        max_call_duration=model.max_call_duration,
        is_active=model.is_active,
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def agent_to_model(entity: Agent) -> AgentModel:
    return AgentModel(
        id=entity.id,
        name=entity.name,
        description=entity.description,
        vapi_assistant_id=entity.vapi_assistant_id,
        business_id=str(entity.business_id) if entity.business_id else None,
        external_id=entity.external_id,
        source_updated_at=entity.source_updated_at,
        webhook_secret_hash=entity.webhook_secret_hash,
        previous_webhook_secret_hash=entity.previous_webhook_secret_hash,
        previous_secret_valid_until=entity.previous_secret_valid_until,
        system_prompt=entity.system_prompt,
        greeting=entity.greeting,
        llm_model=entity.llm_model,
        temperature=entity.temperature,
        voice=entity.voice,
        language=entity.language,
        max_call_duration=entity.max_call_duration,
        is_active=entity.is_active,
        created_at=entity.created_at,
    )


def phone_number_to_entity(model: PhoneNumberModel) -> PhoneNumber:
    return PhoneNumber(
        id=model.id,
        number=E164Number(model.number),
        label=model.label,
        provider=model.provider,
        provider_sid=model.provider_sid,
        is_active=model.is_active,
        agent_id=model.agent_id,
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def phone_number_to_model(entity: PhoneNumber) -> PhoneNumberModel:
    return PhoneNumberModel(
        id=entity.id,
        number=str(entity.number),
        country_code=entity.country_code,
        label=entity.label,
        provider=entity.provider,
        provider_sid=entity.provider_sid,
        is_active=entity.is_active,
        agent_id=entity.agent_id,
        created_at=entity.created_at,
    )


def knowledge_to_entity(model: KnowledgeModel) -> Knowledge:
    return Knowledge(
        id=model.id,
        business_id=_business(model.business_id),
        agent_id=model.agent_id,
        content=model.content,
        embedding=Embedding.of(list(model.embedding), model.embedding_model),
        title=model.title,
        source=model.source,
        chunk_index=model.chunk_index,
        metadata=dict(model.extra or {}),
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def knowledge_to_model(entity: Knowledge) -> KnowledgeModel:
    return KnowledgeModel(
        id=entity.id,
        business_id=str(entity.business_id) if entity.business_id else None,
        agent_id=entity.agent_id,
        content=entity.content,
        content_hash=entity.content_hash,
        embedding=entity.embedding.as_list(),
        embedding_model=entity.embedding.model,
        title=entity.title,
        source=entity.source,
        chunk_index=entity.chunk_index,
        extra=entity.metadata,
        created_at=entity.created_at,
    )


def knowledge_snapshot_to_entity(model: KnowledgeSnapshotModel) -> KnowledgeSnapshot:
    return KnowledgeSnapshot(
        business_id=BusinessSlug(model.business_id),
        updated_at=model.updated_at,
        created_at=model.created_at,
    )


def knowledge_snapshot_to_model(entity: KnowledgeSnapshot) -> KnowledgeSnapshotModel:
    return KnowledgeSnapshotModel(
        business_id=str(entity.business_id),
        updated_at=entity.updated_at,
        created_at=entity.created_at,
    )


def call_to_entity(model: CallModel) -> Call:
    embedding = (
        Embedding.of(list(model.embedding), model.embedding_model or "")
        if model.embedding is not None
        else None
    )
    return Call(
        id=model.id,
        agent_id=model.agent_id,
        vapi_call_id=model.vapi_call_id,
        caller_number=(
            E164Number(model.caller_number) if model.caller_number else None
        ),
        transcript=model.transcript,
        summary=model.summary,
        embedding=embedding,
        started_at=model.started_at,
        ended_at=model.ended_at,
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def call_to_model(entity: Call) -> CallModel:
    return CallModel(
        id=entity.id,
        agent_id=entity.agent_id,
        vapi_call_id=entity.vapi_call_id,
        caller_number=str(entity.caller_number) if entity.caller_number else None,
        transcript=entity.transcript,
        summary=entity.summary,
        embedding=entity.embedding.as_list() if entity.embedding else None,
        embedding_model=entity.embedding.model if entity.embedding else None,
        started_at=entity.started_at,
        ended_at=entity.ended_at,
        created_at=entity.created_at,
    )


def bottleneck_to_entity(model: BottleneckModel) -> Bottleneck:
    return Bottleneck(
        id=model.id,
        agent_id=model.agent_id,
        business_id=_business(model.business_id),
        source=model.source,
        problem=model.problem,
        resolution=model.resolution,
        embedding=Embedding.of(list(model.embedding), model.embedding_model),
        call_id=model.call_id,
        occurred_at=model.occurred_at,
        metadata=dict(model.extra or {}),
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def bottleneck_to_model(entity: Bottleneck) -> BottleneckModel:
    return BottleneckModel(
        id=entity.id,
        agent_id=entity.agent_id,
        business_id=str(entity.business_id) if entity.business_id else None,
        source=entity.source,
        problem=entity.problem,
        resolution=entity.resolution,
        embedding=entity.embedding.as_list(),
        embedding_model=entity.embedding.model,
        call_id=entity.call_id,
        occurred_at=entity.occurred_at,
        # A fresh dict: a plain JSONB column is not change-tracked, and the
        # entity's own dict must not end up aliased into the ORM row.
        extra=dict(entity.metadata),
        created_at=entity.created_at,
    )


def caller_profile_to_entity(model: CallerProfileModel) -> CallerProfile:
    return CallerProfile(
        id=model.id,
        agent_id=model.agent_id,
        caller_number=E164Number(model.caller_number),
        name=model.name,
        created_at=model.created_at,
        updated_at=model.updated_at,
    )


def caller_profile_to_model(entity: CallerProfile) -> CallerProfileModel:
    return CallerProfileModel(
        id=entity.id,
        agent_id=entity.agent_id,
        caller_number=str(entity.caller_number),
        name=entity.name,
        created_at=entity.created_at,
    )


def outbox_to_entity(row: RowMapping) -> OutboxMessage:
    """From a result row rather than a model: the outbox is written and read
    with Core statements (see its repository), so no ORM object exists."""
    return OutboxMessage(
        id=row["id"],
        kind=row["kind"],
        type=row["type"],
        payload=dict(row["payload"]),
        dedupe_key=row["dedupe_key"],
        status=row["status"],
        attempts=row["attempts"],
        available_at=row["available_at"],
        locked_until=row["locked_until"],
        last_error=row["last_error"],
        processed_at=row["processed_at"],
        created_at=row["created_at"],
    )
