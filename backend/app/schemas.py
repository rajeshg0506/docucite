from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class ErrorDetail(BaseModel):
    code: str
    message: str
    detail: str | None = None


class ErrorResponse(BaseModel):
    error: ErrorDetail


class HealthResponse(BaseModel):
    status: Literal["ok", "degraded"]
    vector_store_ready: bool
    document_count: int
    model: str
    embedding_model: str


class DocumentMetadata(BaseModel):
    id: str
    filename: str
    size_bytes: int
    content_type: str
    content_hash: str
    page_count: int | None = None
    chunk_count: int
    created_at: datetime


class DocumentListResponse(BaseModel):
    documents: list[DocumentMetadata]


class UploadFileResult(BaseModel):
    filename: str
    status: Literal["ready", "duplicate", "failed"]
    document: DocumentMetadata | None = None
    reason: str | None = None


class UploadDocumentsResponse(BaseModel):
    results: list[UploadFileResult]


class DeleteDocumentResponse(BaseModel):
    id: str
    deleted: bool
    removed_chunks: int


class ChatHistoryMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=16000)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    history: list[ChatHistoryMessage] = Field(default_factory=list, max_length=20)
    document_ids: list[str] | None = Field(default=None, max_length=50)
    mode: Literal["strict", "hybrid"] | None = None
    detail_level: Literal["concise", "detailed"] = "detailed"


class DocumentPreviewChunk(BaseModel):
    chunk_index: int
    page: int | None = None
    text: str


class DocumentPreviewResponse(BaseModel):
    document: DocumentMetadata
    chunks: list[DocumentPreviewChunk]
    total_chunks: int


class SourcePassage(BaseModel):
    index: int
    document_id: str
    filename: str
    page: int | None = None
    chunk_index: int
    score: float
    text: str
