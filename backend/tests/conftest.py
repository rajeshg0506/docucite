from __future__ import annotations

import io
import math
import re
from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from docx import Document as DocxDocument
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.schemas import ChatHistoryMessage, SourcePassage


class FakeEmbeddingProvider:
    """Deterministic lightweight embedding provider using hashed bag-of-words."""

    DIM = 64

    def _embed_text(self, text: str) -> list[float]:
        vec = [0.0] * self.DIM
        tokens = re.findall(r"[a-z0-9]+", text.lower())
        for tok in tokens:
            idx = sum(ord(ch) * (pos + 1) for pos, ch in enumerate(tok)) % self.DIM
            vec[idx] += 1.0
        norm = math.sqrt(sum(v * v for v in vec))
        if norm > 0:
            vec = [v / norm for v in vec]
        return vec

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        return [self._embed_text(text) for text in texts]

    async def embed_query(self, text: str) -> list[float]:
        return self._embed_text(text)


class FakeLLMClient:
    """Fake streaming LLM client for API and retrieval tests."""

    def __init__(
        self,
        tokens: list[str] | None = None,
        *,
        fail_mid_stream: bool = False,
    ) -> None:
        self.tokens = tokens or ["Based on ", "the document [1], ", "everything works."]
        self.fail_mid_stream = fail_mid_stream
        self.calls: list[dict] = []
        self.rewrite_calls: list[str] = []

    async def rewrite_query(self, query: str, history: list[ChatHistoryMessage]) -> str:
        self.rewrite_calls.append(query)
        return f"standalone: {query}"

    async def stream_answer(
        self,
        *,
        query: str,
        sources: list[SourcePassage],
        history: list[ChatHistoryMessage],
        allow_general_knowledge: bool | None = None,
        detail_level: str = "detailed",
    ) -> AsyncIterator[str]:
        self.calls.append(
            {
                "query": query,
                "sources": sources,
                "history": history,
                "allow_general_knowledge": allow_general_knowledge,
                "detail_level": detail_level,
            }
        )
        for idx, token in enumerate(self.tokens):
            if self.fail_mid_stream and idx == 1:
                raise RuntimeError("Simulated upstream stream failure")
            yield token


def build_minimal_pdf(pages_text: list[str]) -> bytes:
    """Build a valid multi-page PDF 1.4 byte stream readable by pypdf."""
    objects: list[bytes] = []

    # 1: Catalog, 2: Pages, 3: Font
    page_obj_ids: list[int] = []
    next_id = 4
    for _ in pages_text:
        page_obj_ids.append(next_id)
        next_id += 2  # page + content stream

    kids_ref = " ".join(f"{pid} 0 R" for pid in page_obj_ids)
    objects.append(b"1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n")
    pages_obj = f"2 0 obj\n<< /Type /Pages /Kids [{kids_ref}] /Count {len(pages_text)} >>\nendobj\n"
    objects.append(pages_obj.encode())
    objects.append(b"3 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n")

    for idx, text in enumerate(pages_text):
        page_id = page_obj_ids[idx]
        content_id = page_id + 1
        escaped = text.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")
        stream = f"BT\n/F1 12 Tf\n72 720 Td\n({escaped}) Tj\nET\n".encode("latin-1")
        objects.append(
            f"{page_id} 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] "
            f"/Resources << /Font << /F1 3 0 R >> >> "
            f"/Contents {content_id} 0 R >>\nendobj\n".encode()
        )
        objects.append(
            f"{content_id} 0 obj\n<< /Length {len(stream)} >>\nstream\n".encode()
            + stream
            + b"\nendstream\nendobj\n"
        )

    header = b"%PDF-1.4\n"
    offsets: list[int] = []
    body = bytearray(header)
    for obj in objects:
        offsets.append(len(body))
        body.extend(obj)

    xref_pos = len(body)
    body.extend(f"xref\n0 {len(objects) + 1}\n".encode())
    body.extend(b"0000000000 65535 f \n")
    for off in offsets:
        body.extend(f"{off:010d} 00000 n \n".encode())
    body.extend(
        f"trailer\n<< /Size {len(objects) + 1} /Root 1 0 R >>\n"
        f"startxref\n{xref_pos}\n%%EOF\n".encode()
    )
    return bytes(body)


def build_minimal_docx(paragraphs: list[str]) -> bytes:
    """Build an in-memory DOCX document using python-docx."""
    doc = DocxDocument()
    for para in paragraphs:
        doc.add_paragraph(para)
    buf = io.BytesIO()
    doc.save(buf)
    return buf.getvalue()


@pytest.fixture()
def test_settings(tmp_path: Path) -> Settings:
    return Settings(
        gemini_api_key="AIza-test-secret-do-not-expose",
        llm_model="gemini-3.5-flash-lite",
        chroma_persist_dir=tmp_path / "chroma",
        upload_dir=tmp_path / "uploads",
        max_file_size_mb=1,
        max_files_per_request=5,
        similarity_threshold=0.2,
        rate_limit_requests=5,
        rate_limit_window_seconds=60,
        cors_origins="http://localhost:5173",
    )


@pytest.fixture()
def fake_embeddings() -> FakeEmbeddingProvider:
    return FakeEmbeddingProvider()


@pytest.fixture()
def fake_llm() -> FakeLLMClient:
    return FakeLLMClient()


@pytest.fixture()
def client(
    test_settings: Settings,
    fake_embeddings: FakeEmbeddingProvider,
    fake_llm: FakeLLMClient,
):
    app = create_app(
        test_settings,
        embeddings=fake_embeddings,
        llm_client=fake_llm,
    )
    with TestClient(app) as test_client:
        yield test_client
