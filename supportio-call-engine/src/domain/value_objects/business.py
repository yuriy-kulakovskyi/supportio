import re
from dataclasses import dataclass

# Canonical form: lowercase, alphanumerics plus - and _, must start and end
# alphanumeric, 1..64 chars. 64 matches the column width exactly, so a value
# that fits here can never be truncated or rejected by Postgres.
SLUG_PATTERN = re.compile(r"^[a-z0-9](?:[a-z0-9_-]{0,62}[a-z0-9])?$")
MAX_SLUG_LENGTH = 64


class InvalidBusinessSlugError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class BusinessSlug:
    """A business identifier owned by another service, in canonical form.

    This service never validates that the business EXISTS -- it cannot, the
    list lives in another database. All it can guarantee is that two spellings
    of the same slug compare equal.
    """

    value: str

    def __post_init__(self) -> None:
        if not SLUG_PATTERN.match(self.value):
            raise InvalidBusinessSlugError(
                f"{self.value!r} is not a valid business id "
                f"(lowercase letters, digits, - and _, max {MAX_SLUG_LENGTH})"
            )

    @classmethod
    def parse(cls, raw: str) -> "BusinessSlug":
        """Normalise loose input ('  Acme Corp ') before validating."""
        cleaned = re.sub(r"\s+", "-", raw.strip().lower())
        return cls(cleaned)

    @classmethod
    def parse_or_none(cls, raw: str | None) -> "BusinessSlug | None":
        """The ONLY blank-to-NULL conversion in the codebase.

        A blank business id means 'no business', never a business whose id is
        the empty string: an empty-string scope would be a bucket every
        unrelated agent shares.
        """
        if raw is None or not raw.strip():
            return None
        return cls.parse(raw)

    def __str__(self) -> str:
        return self.value
