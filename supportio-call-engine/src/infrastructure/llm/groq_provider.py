"""Groq adapter for the `LLMProvider` port.

The only place the Groq SDK is allowed on the server side: services talk to
the port, so swapping provider is an infrastructure change and nothing more.

The client is built on first use rather than at import, so importing this
module -- which Alembic and every CLI end up doing -- never reaches for an
API key or opens a connection.
"""

from groq import AsyncGroq

from src.application.ports.llm_provider import LLMProvider
from src.config import Settings, settings


class GroqLLMProvider(LLMProvider):
    def __init__(self, app_settings: Settings = settings) -> None:
        self._settings = app_settings
        self._client: AsyncGroq | None = None

    @property
    def model(self) -> str:
        return self._settings.llm_model

    @property
    def client(self) -> AsyncGroq:
        """The raw SDK client, for callers the port does not cover.

        `src.cli.chat` holds a whole tool-calling conversation, which is more
        than `complete_json` can express -- but it has no business owning a
        second client or reading the API key itself. Services must stay on
        the port; this is for adapters and CLIs only.
        """
        return self._get_client()

    async def complete_json(
        self, system: str, user: str, temperature: float = 0.2
    ) -> str:
        completion = await self.client.chat.completions.create(
            model=self.model,
            messages=[
                {"role": "system", "content": system},
                {"role": "user", "content": user},
            ],
            temperature=temperature,
            response_format={"type": "json_object"},
        )
        return (completion.choices[0].message.content or "").strip()

    # --- internals ---------------------------------------------------------

    def _get_client(self) -> AsyncGroq:
        if self._client is None:
            # The SDK's own default waits minutes and retries twice; a stuck
            # completion must fail fast enough for the caller to recover.
            self._client = AsyncGroq(
                api_key=self._settings.groq_api_key,
                timeout=self._settings.llm_timeout_seconds,
                max_retries=1,
            )
        return self._client
