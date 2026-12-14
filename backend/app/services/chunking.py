from __future__ import annotations

import re
from dataclasses import dataclass

_TOKEN_RE = re.compile(r"\w+|[^\w\s]")
_PARAGRAPH_SPLIT_RE = re.compile(r"\n\s*\n+")
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?])\s+")


@dataclass(frozen=True, slots=True)
class TextChunk:
    """Single chunk produced from an ingested document."""

    document_id: str
    filename: str
    page: int | None
    chunk_index: int
    content_hash: str
    text: str
    token_count: int


def estimate_tokens(text: str) -> int:
    """Estimate token count deterministically using word and punctuation units."""
    if not text:
        return 0
    return len(_TOKEN_RE.findall(text))


def _split_oversized_unit(unit: str, max_tokens: int, overlap_tokens: int) -> list[str]:
    """Split a single long sentence or paragraph on word boundaries with overlap."""
    words = unit.split()
    if not words:
        return []

    segments: list[str] = []
    start = 0
    while start < len(words):
        end = start
        token_total = 0
        while end < len(words):
            word_tokens = max(1, estimate_tokens(words[end]))
            if end > start and token_total + word_tokens > max_tokens:
                break
            token_total += word_tokens
            end += 1

        segments.append(" ".join(words[start:end]))
        if end >= len(words):
            break

        if overlap_tokens <= 0:
            start = end
            continue

        # Walk backward from end to retain ~overlap_tokens words
        back = end - 1
        carried = 0
        while back > start:
            carried += max(1, estimate_tokens(words[back]))
            if carried >= overlap_tokens:
                break
            back -= 1
        start = max(start + 1, back)

    return segments


def _split_into_units(text: str, max_tokens: int, overlap_tokens: int) -> list[tuple[str, bool]]:
    """Split text into paragraph/sentence units, flagging paragraph starts."""
    units: list[tuple[str, bool]] = []
    paragraphs = [p.strip() for p in _PARAGRAPH_SPLIT_RE.split(text.strip()) if p.strip()]
    for para in paragraphs:
        if estimate_tokens(para) <= max_tokens:
            units.append((para, True))
            continue

        sentences = [s.strip() for s in _SENTENCE_SPLIT_RE.split(para) if s.strip()]
        for idx, sentence in enumerate(sentences):
            is_para_start = idx == 0
            if estimate_tokens(sentence) <= max_tokens:
                units.append((sentence, is_para_start))
            else:
                for sub_idx, seg in enumerate(
                    _split_oversized_unit(sentence, max_tokens, overlap_tokens)
                ):
                    units.append((seg, is_para_start and sub_idx == 0))
    return units


def _tail_overlap_units(
    current: list[tuple[str, bool, int]], overlap_tokens: int
) -> list[tuple[str, bool, int]]:
    """Return trailing units from current chunk up to overlap_tokens."""
    if overlap_tokens <= 0 or not current:
        return []
    kept: list[tuple[str, bool, int]] = []
    total = 0
    for item in reversed(current):
        if kept and total + item[2] > overlap_tokens:
            break
        kept.append(item)
        total += item[2]
        if total >= overlap_tokens:
            break
    kept.reverse()
    # Avoid keeping the entire chunk if it only had one unit
    if len(kept) == len(current) and len(current) == 1:
        words = current[0][0].split()
        if len(words) <= 1:
            return []
        tail_words: list[str] = []
        tail_tokens = 0
        for w in reversed(words):
            wt = max(1, estimate_tokens(w))
            if tail_words and tail_tokens + wt > overlap_tokens:
                break
            tail_words.append(w)
            tail_tokens += wt
        tail_words.reverse()
        tail_text = " ".join(tail_words)
        return [(tail_text, False, estimate_tokens(tail_text))]
    return kept


def _join_units(units: list[tuple[str, bool, int]]) -> str:
    parts: list[str] = []
    for idx, (text, is_para_start, _) in enumerate(units):
        if idx == 0:
            parts.append(text)
        elif is_para_start:
            parts.append("\n\n" + text)
        else:
            parts.append(" " + text)
    return "".join(parts).strip()


def chunk_pages(
    pages: list[tuple[int | None, str]],
    *,
    document_id: str,
    filename: str,
    content_hash: str,
    chunk_size_tokens: int = 500,
    overlap_ratio: float = 0.15,
) -> list[TextChunk]:
    """Split extracted document pages into overlapping boundary-aware chunks."""
    overlap_tokens = max(0, int(round(chunk_size_tokens * overlap_ratio)))
    chunks: list[TextChunk] = []
    chunk_index = 0

    for page_num, page_text in pages:
        cleaned = page_text.strip()
        if not cleaned:
            continue

        units = _split_into_units(cleaned, chunk_size_tokens, overlap_tokens)
        if not units:
            continue

        current: list[tuple[str, bool, int]] = []
        current_tokens = 0

        for unit_text, is_para_start in units:
            unit_tokens = max(1, estimate_tokens(unit_text))
            if current and current_tokens + unit_tokens > chunk_size_tokens:
                chunk_text = _join_units(current)
                if chunk_text:
                    chunks.append(
                        TextChunk(
                            document_id=document_id,
                            filename=filename,
                            page=page_num,
                            chunk_index=chunk_index,
                            content_hash=content_hash,
                            text=chunk_text,
                            token_count=estimate_tokens(chunk_text),
                        )
                    )
                    chunk_index += 1

                overlap_units = _tail_overlap_units(current, overlap_tokens)
                # Ensure the next unit can always fit alongside overlap
                while (
                    overlap_units
                    and sum(u[2] for u in overlap_units) + unit_tokens > chunk_size_tokens
                ):
                    overlap_units.pop(0)
                current = list(overlap_units)
                current_tokens = sum(u[2] for u in current)

            current.append((unit_text, is_para_start, unit_tokens))
            current_tokens += unit_tokens

        if current:
            chunk_text = _join_units(current)
            if chunk_text:
                chunks.append(
                    TextChunk(
                        document_id=document_id,
                        filename=filename,
                        page=page_num,
                        chunk_index=chunk_index,
                        content_hash=content_hash,
                        text=chunk_text,
                        token_count=estimate_tokens(chunk_text),
                    )
                )
                chunk_index += 1

    return chunks
