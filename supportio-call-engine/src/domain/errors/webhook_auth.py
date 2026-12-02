"""Why a webhook call was refused.

Each carries a short, fixed `reason` code: that code is all that is logged
or counted, never the secret or anything derived from it. The caller is told
nothing beyond 401, so it cannot probe which check it failed.
"""


class WebhookAuthenticationError(PermissionError):
    reason: str = "rejected"

    def __init__(self) -> None:
        super().__init__(self.reason)


class MissingWebhookSecretError(WebhookAuthenticationError):
    reason = "missing_secret"


class UnknownAssistantError(WebhookAuthenticationError):
    reason = "unknown_assistant"


class InactiveAgentError(WebhookAuthenticationError):
    reason = "inactive_agent"


class AgentHasNoSecretError(WebhookAuthenticationError):
    reason = "no_secret_configured"


class WebhookSecretMismatchError(WebhookAuthenticationError):
    reason = "secret_mismatch"
