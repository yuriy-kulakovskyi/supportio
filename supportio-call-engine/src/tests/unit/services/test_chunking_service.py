import pytest

from src.application.services.chunking_service import ChunkingService


def test_packs_short_paragraphs_into_one_chunk():
    chunks = ChunkingService(max_chars=40).split("Open at 9.\n\nClosed on Sunday.")

    assert chunks == ["Open at 9.\n\nClosed on Sunday."]


def test_starts_a_new_chunk_when_the_next_paragraph_does_not_fit():
    chunks = ChunkingService(max_chars=20).split(
        "Open at 9.\n\nClosed on Sunday.\n\nCash only."
    )

    assert chunks == ["Open at 9.", "Closed on Sunday.", "Cash only."]


def test_flattens_whitespace_inside_a_paragraph_and_skips_blank_ones():
    chunks = ChunkingService(max_chars=100).split(
        "\n\n  Line one\n   line two  \n\n\n   \n\nThird"
    )

    assert chunks == ["Line one line two\n\nThird"]


def test_splits_a_long_paragraph_on_sentence_ends():
    text = "First sentence here. Second one is here. Third one too!"

    chunks = ChunkingService(max_chars=25).split(text)

    assert chunks == ["First sentence here.", "Second one is here.", "Third one too!"]


def test_splits_a_sentence_longer_than_a_chunk_on_spaces():
    chunks = ChunkingService(max_chars=12).split("alpha beta gamma delta epsilon")

    assert chunks == ["alpha beta", "gamma delta", "epsilon"]


def test_splits_a_word_longer_than_a_chunk_anywhere():
    chunks = ChunkingService(max_chars=4).split("abcdefghij")

    assert chunks == ["abcd", "efgh", "ij"]


def test_blank_text_has_no_chunks():
    assert ChunkingService(max_chars=10).split(" \n\n \t ") == []


def test_keeps_cyrillic_text_intact():
    text = "\n\n".join(["Ми працюємо з 9 до 18.", "Неділя: вихідний."])

    assert ChunkingService(max_chars=600).split(text) == [text]


@pytest.mark.parametrize("max_chars", [7, 600])
def test_no_chunk_is_longer_than_the_limit(max_chars: int):
    text = ("Short.\n\n" * 50) + ("word " * 300) + ("x" * 2000) + " Done."

    chunks = ChunkingService(max_chars=max_chars).split(text)

    assert chunks
    assert max(len(chunk) for chunk in chunks) <= max_chars


def test_twenty_megabytes_of_short_lines_stays_under_the_chunk_cap():
    # The portal's cap, as one-line paragraphs: the worst layout for a
    # paragraph-per-chunk splitter.
    line = "Price of item 1234: 56 UAH.\n\n"
    text = line * (20 * 1024 * 1024 // len(line.encode()))

    chunks = ChunkingService(max_chars=600).split(text)

    assert len(chunks) < 40_000


def test_refuses_a_limit_below_one():
    with pytest.raises(ValueError):
        ChunkingService(max_chars=0)
