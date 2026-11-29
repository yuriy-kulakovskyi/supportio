import re
from dataclasses import dataclass

E164_PATTERN = re.compile(r"^\+[1-9]\d{6,14}$")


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
    def parse(cls, raw: str) -> "E164Number":
        """Normalise loose input ('+38 (067) 123-45-67') before validating."""
        cleaned = re.sub(r"[\s\-().]", "", raw.strip())
        if cleaned.startswith("00"):
            cleaned = "+" + cleaned[2:]
        return cls(cleaned)

    @property
    def country_code(self) -> str:
        return self.value[1:3]

    def __str__(self) -> str:
        return self.value
