from abc import ABC, abstractmethod


class LLMProvider(ABC):
    """Port for whatever turns a prompt into text.

    Extraction needs judgement, not retrieval, so it needs a language model.
    The port exists so the use case that calls one never imports a vendor
    SDK -- the same reason `EmbeddingProvider` exists.
    """

    @property
    @abstractmethod
    def model(self) -> str: ...

    @abstractmethod
    async def complete_json(
        self, system: str, user: str, temperature: float = 0.2
    ) -> str:
        """Return the model's reply as a raw JSON object string."""
