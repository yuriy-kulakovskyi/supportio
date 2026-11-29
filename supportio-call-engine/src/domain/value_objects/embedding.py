from dataclasses import dataclass
from math import sqrt


class InvalidEmbeddingError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class Embedding:
    """A dense vector together with the model that produced it."""

    vector: tuple[float, ...]
    model: str

    def __post_init__(self) -> None:
        if not self.vector:
            raise InvalidEmbeddingError("embedding vector is empty")

    @classmethod
    def of(cls, values: list[float], model: str) -> "Embedding":
        return cls(tuple(values), model)

    @property
    def dimensions(self) -> int:
        return len(self.vector)

    def cosine_similarity(self, other: "Embedding") -> float:
        if self.dimensions != other.dimensions:
            raise InvalidEmbeddingError(
                f"dimension mismatch: {self.dimensions} vs {other.dimensions}"
            )
        dot = sum(a * b for a, b in zip(self.vector, other.vector, strict=True))
        norm = sqrt(sum(a * a for a in self.vector)) * sqrt(
            sum(b * b for b in other.vector)
        )
        return dot / norm if norm else 0.0

    def as_list(self) -> list[float]:
        return list(self.vector)
