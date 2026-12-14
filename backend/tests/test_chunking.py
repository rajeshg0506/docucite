from __future__ import annotations

from app.services.chunking import chunk_pages, estimate_tokens


def test_chunk_pages_splits_with_overlap_and_preserves_pages() -> None:
    page1_sentences = [
        f"Sentence number {i} discusses renewable solar grid storage and inverter efficiency."
        for i in range(1, 30)
    ]
    page2_text = "Second page covers wind turbine maintenance schedules and gearbox inspection."

    chunks = chunk_pages(
        [(1, " ".join(page1_sentences)), (2, page2_text)],
        document_id="doc-1",
        filename="energy.pdf",
        content_hash="abc123",
        chunk_size_tokens=80,
        overlap_ratio=0.15,
    )

    assert len(chunks) >= 4
    page1_chunks = [c for c in chunks if c.page == 1]
    page2_chunks = [c for c in chunks if c.page == 2]

    assert len(page1_chunks) >= 3
    assert len(page2_chunks) == 1
    assert [c.chunk_index for c in chunks] == list(range(len(chunks)))

    # Verify chunk token bound and overlap between consecutive page 1 chunks
    for c in page1_chunks:
        assert c.token_count <= 85
        assert c.document_id == "doc-1"
        assert c.filename == "energy.pdf"
        assert c.content_hash == "abc123"

    first_words = page1_chunks[0].text.split()
    second_words = page1_chunks[1].text.split()
    assert any(word in second_words[:20] for word in first_words[-15:])


def test_chunk_pages_splits_oversized_sentence() -> None:
    long_sentence = " ".join(f"token{i}" for i in range(140))
    chunks = chunk_pages(
        [(None, long_sentence)],
        document_id="doc-2",
        filename="notes.txt",
        content_hash="hash2",
        chunk_size_tokens=50,
        overlap_ratio=0.2,
    )

    assert len(chunks) >= 3
    assert all(c.page is None for c in chunks)
    assert all(estimate_tokens(c.text) <= 55 for c in chunks)
