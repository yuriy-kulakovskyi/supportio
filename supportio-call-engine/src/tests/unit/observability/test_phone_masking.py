import pytest

from src.domain.value_objects.phone import E164Number, mask_phone
from src.infrastructure.configs.logging_config import redact


def test_keeps_the_first_six_and_last_four():
    assert mask_phone("+380671234567") == "+38067***4567"


def test_value_object_masks_itself():
    assert E164Number("+380671234567").masked() == "+38067***4567"


@pytest.mark.parametrize("raw", ["", "+3806712", "1234567890"])
def test_too_short_to_mask_is_fully_starred(raw: str):
    assert mask_phone(raw) == "*" * len(raw)


def test_surrounding_whitespace_does_not_count_towards_what_is_kept():
    assert mask_phone("  +380671234567 ") == "+38067***4567"


def test_redaction_catches_a_number_the_call_site_forgot():
    assert redact("no agent for +380671234567, giving up") == (
        "no agent for +38067***4567, giving up"
    )


def test_redaction_leaves_already_masked_numbers_and_plain_digits_alone():
    line = "number +38067***4567, took 1234567 us"
    assert redact(line) == line
