from __future__ import annotations

import pytest

from app.config import Settings
from app.services.ingestion import (
    IngestionService,
    IngestionValidationError,
    compute_content_hash,
    sanitize_filename,
)
from app.services.vector_store import ChromaVectorStore
from tests.conftest import FakeEmbeddingProvider, build_minimal_docx, build_minimal_pdf


def test_sanitize_filename_prevents_path_traversal() -> None:
    assert sanitize_filename("../../etc/passwd.txt") == "passwd.txt"
    assert sanitize_filename(r"C:\Users\secret\..\..\report final?.pdf") == "report final.pdf"

    with pytest.raises(IngestionValidationError):
        sanitize_filename("..")
    with pytest.raises(IngestionValidationError):
        sanitize_filename("bad\x00name.txt")


async def test_hash_deduplication_prevents_duplicate_chunks(
    test_settings: Settings,
    fake_embeddings: FakeEmbeddingProvider,
) -> None:
    store = ChromaVectorStore(test_settings.chroma_persist_dir)
    try:
        service = IngestionService(
            settings=test_settings,
            embeddings=fake_embeddings,
            vector_store=store,
        )
        payload = b"Annual security policy requires hardware keys for production access."
        first = await service.ingest_file(
            raw_filename="policy.txt",
            content_type="text/plain",
            data=payload,
        )
        second = await service.ingest_file(
            raw_filename="policy_copy.txt",
            content_type="text/plain",
            data=payload,
        )

        assert first.status == "ready"
        assert first.document is not None
        assert first.document.content_hash == compute_content_hash(payload)

        assert second.status == "duplicate"
        assert second.document is not None
        assert second.document.id == first.document.id

        docs = await store.list_documents()
        assert len(docs) == 1
    finally:
        store.close()


async def test_pdf_and_docx_extraction_preserve_content(
    test_settings: Settings,
    fake_embeddings: FakeEmbeddingProvider,
) -> None:
    store = ChromaVectorStore(test_settings.chroma_persist_dir)
    try:
        service = IngestionService(
            settings=test_settings,
            embeddings=fake_embeddings,
            vector_store=store,
        )
        pdf_bytes = build_minimal_pdf(
            ["Quarterly revenue reached twelve million dollars.", "Operating margin improved."]
        )
        docx_bytes = build_minimal_docx(
            ["Employee onboarding checklist.", "Complete security training in week one."]
        )

        pdf_res = await service.ingest_file(
            raw_filename="finance.pdf",
            content_type="application/pdf",
            data=pdf_bytes,
        )
        docx_res = await service.ingest_file(
            raw_filename="onboarding.docx",
            content_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            data=docx_bytes,
        )

        assert pdf_res.status == "ready"
        assert pdf_res.document is not None
        assert pdf_res.document.page_count == 2

        assert docx_res.status == "ready"
        assert docx_res.document is not None
        assert docx_res.document.page_count is None
    finally:
        store.close()
