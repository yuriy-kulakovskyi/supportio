"""Translation between ORM rows and domain entities."""

from src.domain.entities.agent import Agent
from src.domain.entities.bottleneck import Bottleneck
from src.domain.entities.call import Call
from src.domain.entities.knowledge import Knowledge
from src.domain.entities.phone_number import PhoneNumber
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.embedding import Embedding
from src.domain.value_objects.phone import E164Number
from src.infrastructure.db.models.agent import AgentModel
from src.infrastructure.db.models.bottleneck import BottleneckModel
from src.infrastructure.db.models.call import CallModel
from src.infrastructure.db.models.knowledge import KnowledgeModel
from src.infrastructure.db.models.phone_number import PhoneNumberModel


def agent_to_entity(model: AgentModel) -> Agent:
    return Agent(
        id=model.id,
        name=model.name,
        description=model.description,
        vapi_assistant_id=model.vapi_assistant_id,
        business_id=(
            BusinessSlug.parse(model.business_id) if model.business_id else None
        ),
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
        agent_id=entity.agent_id,
        content=entity.content,
        embedding=entity.embedding.as_list(),
        embedding_model=entity.embedding.model,
        title=entity.title,
        source=entity.source,
        chunk_index=entity.chunk_index,
        extra=entity.metadata,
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
        business_id=(
            BusinessSlug.parse(model.business_id) if model.business_id else None
        ),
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
