"""Local sentence-transformers adapter for the `EmbeddingProvider` port.

Runs the model in-process: no API key, no per-call cost, no network hop.

Two details this model family demands:

* E5 models are trained with `query:` / `passage:` prefixes and retrieve
  noticeably worse without them, so the prefixes are applied here rather
  than leaking into the use cases.
* Encoding is synchronous CPU work. Every call goes through
  `asyncio.to_thread`, otherwise it blocks the event loop — and every
  other caller on this worker — for the duration.
"""

import asyncio
import logging
from threading import Lock

from sentence_transformers import SentenceTransformer

from src.application.ports.embedding_provider import EmbeddingProvider
from src.config import Settings, settings
from src.domain.value_objects.embedding import Embedding

logger = logging.getLogger(__name__)

QUERY_PREFIX = "query: "
PASSAGE_PREFIX = "passage: "


class EmbeddingDimensionMismatchError(RuntimeError):
    pass


class SentenceTransformerEmbeddingProvider(EmbeddingProvider):
    def __init__(self, app_settings: Settings = settings) -> None:
        self._settings = app_settings
        self._model: SentenceTransformer | None = None
        self._warm = False
        self._lock = Lock()
        # One encode at a time. Each one already spreads over every CPU thread
        # torch has, so two at once only fight over the same cores: on a call
        # that turned a ~100 ms lookup into 13 s and timed the tool out.
        # Queued, each still takes its ~100 ms.
        self._encode_lock = Lock()

    @property
    def model(self) -> str:
        return self._settings.embedding_model

    @property
    def dimensions(self) -> int:
        return self._settings.embedding_dim

    @property
    def is_ready(self) -> bool:
        return self._warm

    async def warmup(self) -> None:
        """Load the weights and run one encode before the first caller.

        Loading alone is not enough: the first encode after start pays a
        one-off initialisation of its own (~1.7 s measured in the container),
        which would otherwise land on a live call's tool lookup.
        """
        await asyncio.to_thread(self._encode_sync, [QUERY_PREFIX + "warm up"])
        self._warm = True

    async def embed_query(self, text: str) -> Embedding:
        vectors = await self._encode([QUERY_PREFIX + text])
        return Embedding.of(vectors[0], self.model)

    async def embed_documents(self, texts: list[str]) -> list[Embedding]:
        if not texts:
            return []
        vectors = await self._encode([PASSAGE_PREFIX + text for text in texts])
        return [Embedding.of(vector, self.model) for vector in vectors]

    # --- internals ---------------------------------------------------------

    def _load(self) -> SentenceTransformer:
        with self._lock:
            if self._model is None:
                logger.info("Loading embedding model %s", self.model)
                model = SentenceTransformer(self.model)
                self._check_dimensions(model)
                self._model = model
            return self._model

    def _check_dimensions(self, model: SentenceTransformer) -> None:
        """Fail at load, not at INSERT against a fixed-width vector column."""
        getter = (
            getattr(model, "get_embedding_dimension", None)
            or model.get_sentence_embedding_dimension
        )
        actual = getter()
        if actual != self.dimensions:
            raise EmbeddingDimensionMismatchError(
                f"{self.model} produces {actual} dimensions, but the database "
                f"column and settings expect {self.dimensions}"
            )

    async def _encode(self, texts: list[str]) -> list[list[float]]:
        return await asyncio.to_thread(self._encode_sync, texts)

    def _encode_sync(self, texts: list[str]) -> list[list[float]]:
        model = self._load()
        with self._encode_lock:
            # Normalised vectors keep cosine distance well behaved in pgvector.
            matrix = model.encode(
                texts, normalize_embeddings=True, show_progress_bar=False
            )
        return [[float(value) for value in row] for row in matrix]
