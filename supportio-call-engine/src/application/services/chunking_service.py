"""Splitting knowledge text into the chunks that get embedded and searched.

Chunks are packed up to `max_chars`, so their number follows the size of the
text, not how many lines it has: a snapshot's chunk cap then bounds the work
an edit can cause, whatever the layout of the documents.
"""

import re

PARAGRAPH_BREAK = re.compile(r"\n\s*\n")
SENTENCE_END = re.compile(r"(?<=[.!?])\s+")

# Between paragraphs packed into one chunk, and between pieces of one.
PARAGRAPH_SEPARATOR = "\n\n"
PIECE_SEPARATOR = " "


class ChunkingService:
    def __init__(self, max_chars: int) -> None:
        if max_chars < 1:
            raise ValueError("max_chars must be positive")
        self._max_chars = max_chars

    def split(self, text: str) -> list[str]:
        """Paragraphs, packed together while they fit; an over-long one is
        split on sentence ends, then on spaces, then anywhere. Every chunk is
        at most `max_chars` long."""
        chunks: list[str] = []
        current = ""

        for paragraph in PARAGRAPH_BREAK.split(text):
            paragraph = " ".join(paragraph.split())
            if not paragraph:
                continue
            separator = PARAGRAPH_SEPARATOR
            for piece in self._pieces(paragraph):
                if not current:
                    current = piece
                elif len(current) + len(separator) + len(piece) <= self._max_chars:
                    current = f"{current}{separator}{piece}"
                else:
                    chunks.append(current)
                    current = piece
                separator = PIECE_SEPARATOR

        if current:
            chunks.append(current)
        return chunks

    def _pieces(self, paragraph: str) -> list[str]:
        """The paragraph whole when it fits, otherwise parts that each do."""
        if len(paragraph) <= self._max_chars:
            return [paragraph]
        pieces: list[str] = []
        for sentence in SENTENCE_END.split(paragraph):
            if len(sentence) <= self._max_chars:
                pieces.append(sentence)
                continue
            # A sentence longer than a chunk (a list without full stops, a
            # table row): by words, and a word longer still by characters.
            for word in sentence.split(" "):
                pieces.extend(
                    word[i : i + self._max_chars]
                    for i in range(0, len(word), self._max_chars)
                )
        return pieces
