"""Webhook authentication, run before the payload is dispatched.

A FastAPI dependency rather than a step in the handler, so no handler can be
reached without it and the handler itself stays about the call.
"""

from typing import Annotated

from fastapi import Depends, Header, HTTPException, status

from src.application.use_cases.authenticate_webhook import (
    AuthenticateWebhookCommand,
)
from src.controllers.vapi.mapping import assistant_id
from src.controllers.vapi.payload import ASSISTANT_REQUEST_EVENT, VapiWebhookPayload
from src.infrastructure.dependencies import AuthenticateWebhookUseCaseDep
from src.infrastructure.metrics import count_unauthorized_webhook

BEARER_PREFIX = "bearer "


def _presented_secret(
    x_vapi_secret: str | None, authorization: str | None
) -> str | None:
    """The secret, from whichever of the two headers Vapi was set up to send."""
    if x_vapi_secret:
        return x_vapi_secret
    if authorization and authorization.lower().startswith(BEARER_PREFIX):
        return authorization[len(BEARER_PREFIX) :].strip() or None
    return None


async def authenticated_webhook(
    payload: VapiWebhookPayload,
    authenticate: AuthenticateWebhookUseCaseDep,
    x_vapi_secret: Annotated[str | None, Header()] = None,
    authorization: Annotated[str | None, Header()] = None,
) -> None:
    message = payload.message
    outcome = await authenticate.execute(
        AuthenticateWebhookCommand(
            assistant_id=assistant_id(message),
            secret=_presented_secret(x_vapi_secret, authorization),
            routing=message.type == ASSISTANT_REQUEST_EVENT,
        )
    )
    if not outcome.accepted:
        count_unauthorized_webhook(message.type)
        # No detail: which check failed is for our log, not for the caller.
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED)


AuthenticatedWebhook = Depends(authenticated_webhook)
