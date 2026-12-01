import re
from dataclasses import dataclass

E164_PATTERN = re.compile(r"^\+[1-9]\d{6,14}$")

# How much of a number a log line may show: enough to tell the country and
# operator apart, and to match a caller against their last digits, but never
# the whole number.
MASK_KEEP_HEAD = 6
MASK_KEEP_TAIL = 4
MASK_FILL = "***"


def mask_phone(raw: str) -> str:
    """A phone number made safe to log: '+380671234567' -> '+38067***4567'.

    Takes raw, unparsed input on purpose: the numbers most worth logging are
    the ones that failed to parse. Anything too short to keep both ends and
    still hide a digit is starred out completely.
    """
    raw = raw.strip()
    if len(raw) <= MASK_KEEP_HEAD + MASK_KEEP_TAIL:
        return "*" * len(raw)
    return raw[:MASK_KEEP_HEAD] + MASK_FILL + raw[-MASK_KEEP_TAIL:]


class InvalidPhoneNumberError(ValueError):
    pass


@dataclass(frozen=True, slots=True)
class E164Number:
    """A phone number in E.164 form, e.g. +380671234567."""

    value: str

    def __post_init__(self) -> None:
        if not E164_PATTERN.match(self.value):
            raise InvalidPhoneNumberError(f"{self.value!r} is not a valid E.164 number")

    @classmethod
    def parse(cls, raw: str) -> E164Number:
        """Normalise loose input ('+38 (067) 123-45-67') before validating."""
        cleaned = re.sub(r"[\s\-().]", "", raw.strip())
        if cleaned.startswith("00"):
            cleaned = "+" + cleaned[2:]
        return cls(cleaned)

    @property
    def country_code(self) -> str:
        return self.value[1:3]

    def masked(self) -> str:
        """This number as it may appear in a log line."""
        return mask_phone(self.value)

    def __str__(self) -> str:
        return self.value
