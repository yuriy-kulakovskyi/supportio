"""Contract payloads to use case commands. Raises ValueError for a value
the domain refuses (a malformed number or business id)."""

from src.application.services.phone_number_service import NumberRoute
from src.application.use_cases.deactivate_agent import DeactivateAgentCommand
from src.application.use_cases.upsert_agent_from_business import (
    UpsertAgentFromBusinessCommand,
)
from src.domain.entities.agent import AgentSnapshot
from src.domain.value_objects.business import BusinessSlug
from src.domain.value_objects.phone import E164Number
from src.infrastructure.messaging.contract import AgentDeleted, AgentUpserted


def to_upsert_command(payload: AgentUpserted) -> UpsertAgentFromBusinessCommand:
    return UpsertAgentFromBusinessCommand(
        snapshot=AgentSnapshot(
            external_id=payload.external_id,
            vapi_assistant_id=payload.vapi_assistant_id,
            business_id=BusinessSlug(payload.business_id),
            name=payload.name,
            description=payload.description,
            system_prompt=payload.system_prompt,
            greeting=payload.greeting,
            voice=payload.voice,
            language=payload.language,
            llm_model=payload.llm_model,
            temperature=payload.temperature,
            max_call_duration=payload.max_call_duration,
            is_active=payload.is_active,
            updated_at=payload.updated_at,
        ),
        numbers=[
            NumberRoute(
                number=E164Number(entry.number),
                provider=entry.provider,
                provider_sid=entry.provider_sid,
                label=entry.label,
            )
            for entry in payload.phone_numbers
        ],
        webhook_secret=(
            payload.webhook_secret.get_secret_value()
            if payload.webhook_secret is not None
            else None
        ),
    )


def to_deactivate_command(payload: AgentDeleted) -> DeactivateAgentCommand:
    return DeactivateAgentCommand(
        external_id=payload.external_id,
        vapi_assistant_id=payload.vapi_assistant_id,
        updated_at=payload.updated_at,
    )
