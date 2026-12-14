from __future__ import annotations

import hashlib
import io
import logging
import re
import uuid
from datetime import UTC, datetime
from pathlib import Path

from docx import Document as DocxDocument
from pypdf import PdfReader

from app.config import Settings
from app.schemas import DocumentMetadata, UploadFileResult
from app.services.chunking import chunk_pages
from app.services.embeddings import EmbeddingProvider
from app.services.vector_store import VectorStore

logger = logging.getLogger(__name__)

ALLOWED_EXTENSIONS = {".pdf", ".txt", ".md", ".docx"}

ALLOWED_MIME_BY_EXTENSION: dict[str, set[str]] = {
    ".pdf": {"application/pdf", "application/x-pdf"},
    ".txt": {"text/plain"},
    ".md": {"text/markdown", "text/x-markdown", "text/plain"},
    ".docx": {
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/zip",
    },
}

_SAFE_FILENAME_RE = re.compile(r"[^A-Za-z0-9._ -]+")


class IngestionValidationError(Exception):
    """Raised when an uploaded file fails security, type, size, or extraction checks."""

    def __init__(self, code: str, message: str) -> None:
        super().__init__(message)
        self.code = code
        self.message = message


def sanitize_filename(raw_filename: str | None) -> str:
    """Strip path segments and unsafe characters to prevent path traversal."""
    if not raw_filename:
        raise IngestionValidationError("INVALID_FILENAME", "Filename is missing.")

    if "\x00" in raw_filename:
        raise IngestionValidationError("INVALID_FILENAME", "Filename contains invalid characters.")

    normalized = raw_filename.replace("\\", "/").strip()
    basename = normalized.rsplit("/", 1)[-1] if "/" in normalized else normalized

    if not basename or basename in {".", ".."} or ".." in Path(basename).parts:
        raise IngestionValidationError("INVALID_FILENAME", "Invalid filename.")

    stem = Path(basename).stem
    suffix = Path(basename).suffix.lower()

    clean_stem = _SAFE_FILENAME_RE.sub("_", stem).strip(" ._-")
    if not clean_stem:
        clean_stem = "document"
    clean_stem = clean_stem[:120]

    return f"{clean_stem}{suffix}"


def compute_content_hash(data: bytes) -> str:
    """Compute SHA-256 hex digest of raw document bytes."""
    return hashlib.sha256(data).hexdigest()


def _validate_content_signature(extension: str, data: bytes) -> None:
    if extension == ".pdf":
        if not data.lstrip().startswith(b"%PDF-"):
            raise IngestionValidationError(
                "INVALID_FILE_CONTENT", "File content does not match PDF format."
            )
    elif extension == ".docx":
        if not data.startswith(b"PK\x03\x04"):
            raise IngestionValidationError(
                "INVALID_FILE_CONTENT", "File content does not match DOCX format."
            )
    elif extension in {".txt", ".md"} and b"\x00" in data:
        raise IngestionValidationError(
            "INVALID_FILE_CONTENT", "Binary data is not allowed in text files."
        )


def validate_upload_file(
    *,
    raw_filename: str | None,
    content_type: str | None,
    data: bytes,
    max_file_size_bytes: int,
) -> tuple[str, str, str]:
    """Validate extension, MIME type, content signature, and byte size."""
    safe_name = sanitize_filename(raw_filename)
    extension = Path(safe_name).suffix.lower()
    if extension not in ALLOWED_EXTENSIONS:
        raise IngestionValidationError(
            "UNSUPPORTED_FILE_TYPE",
            f"Unsupported file type '{extension or 'unknown'}'. Allowed: .pdf, .txt, .md, .docx.",
        )

    if not data:
        raise IngestionValidationError("EMPTY_FILE", "Uploaded file is empty.")

    if len(data) > max_file_size_bytes:
        limit_mb = max(1, max_file_size_bytes // (1024 * 1024))
        raise IngestionValidationError(
            "FILE_TOO_LARGE",
            f"File exceeds the {limit_mb} MB size limit.",
        )

    mime = (content_type or "").split(";", 1)[0].strip().lower()
    allowed_mimes = ALLOWED_MIME_BY_EXTENSION[extension]
    if mime and mime != "application/octet-stream" and mime not in allowed_mimes:
        raise IngestionValidationError(
            "INVALID_MIME_TYPE",
            f"MIME type '{mime}' is not valid for {extension} files.",
        )

    _validate_content_signature(extension, data)
    resolved_mime = mime if mime in allowed_mimes else sorted(allowed_mimes)[0]
    return safe_name, extension, resolved_mime


def extract_document_pages(
    extension: str, data: bytes
) -> tuple[list[tuple[int | None, str]], int | None]:
    """Extract text from a supported document, keeping 1-based page numbers for PDFs."""
    try:
        if extension == ".pdf":
            reader = PdfReader(io.BytesIO(data))
            pages: list[tuple[int | None, str]] = []
            for page_idx, page in enumerate(reader.pages, start=1):
                extracted = (page.extract_text() or "").strip()
                if extracted:
                    pages.append((page_idx, extracted))
            page_count = len(reader.pages)
            if not pages:
                raise IngestionValidationError(
                    "EMPTY_DOCUMENT",
                    "No extractable text was found in the PDF.",
                )
            return pages, page_count

        if extension == ".docx":
            doc = DocxDocument(io.BytesIO(data))
            blocks: list[str] = []
            for para in doc.paragraphs:
                text = para.text.strip()
                if text:
                    blocks.append(text)
            for table in doc.tables:
                for row in table.rows:
                    cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
                    if cells:
                        blocks.append(" | ".join(cells))
            full_text = "\n\n".join(blocks).strip()
            if not full_text:
                raise IngestionValidationError(
                    "EMPTY_DOCUMENT",
                    "No extractable text was found in the DOCX file.",
                )
            return [(None, full_text)], None

        if extension in {".txt", ".md"}:
            try:
                text = data.decode("utf-8-sig")
            except UnicodeDecodeError as exc:
                raise IngestionValidationError(
                    "INVALID_ENCODING",
                    "Text files must be UTF-8 encoded.",
                ) from exc
            if not text.strip():
                raise IngestionValidationError(
                    "EMPTY_DOCUMENT",
                    "Document contains no readable text.",
                )
            return [(None, text.strip())], None
    except IngestionValidationError:
        raise
    except Exception as exc:
        raise IngestionValidationError(
            "EXTRACTION_FAILED",
            "Could not parse document contents.",
        ) from exc

    raise IngestionValidationError("UNSUPPORTED_FILE_TYPE", "Unsupported document type.")


class IngestionService:
    """Handles validation, deduplication, extraction, chunking, and indexing."""

    def __init__(
        self,
        *,
        settings: Settings,
        embeddings: EmbeddingProvider,
        vector_store: VectorStore,
    ) -> None:
        self._settings = settings
        self._embeddings = embeddings
        self._vector_store = vector_store
        self._upload_dir = settings.upload_dir
        self._upload_dir.mkdir(parents=True, exist_ok=True)

    async def ingest_file(
        self,
        *,
        raw_filename: str | None,
        content_type: str | None,
        data: bytes,
    ) -> UploadFileResult:
        display_name = raw_filename or "unknown"
        try:
            safe_name, extension, resolved_mime = validate_upload_file(
                raw_filename=raw_filename,
                content_type=content_type,
                data=data,
                max_file_size_bytes=self._settings.max_file_size_bytes,
            )
            display_name = safe_name
            content_hash = compute_content_hash(data)

            existing = await self._vector_store.find_by_hash(content_hash)
            if existing is not None:
                logger.info(
                    "Skipped duplicate document upload",
                    extra={"document_id": existing.id, "doc_filename": safe_name},
                )
                return UploadFileResult(
                    filename=safe_name,
                    status="duplicate",
                    document=existing,
                    reason="An identical file has already been indexed.",
                )

            pages, page_count = extract_document_pages(extension, data)
            document_id = str(uuid.uuid4())
            chunks = chunk_pages(
                pages,
                document_id=document_id,
                filename=safe_name,
                content_hash=content_hash,
                chunk_size_tokens=self._settings.chunk_size_tokens,
                overlap_ratio=self._settings.chunk_overlap_ratio,
            )
            if not chunks:
                raise IngestionValidationError(
                    "EMPTY_DOCUMENT",
                    "Document produced no indexable chunks.",
                )

            embeddings = await self._embeddings.embed_documents([chunk.text for chunk in chunks])

            stored_path = self._upload_dir / f"{document_id}{extension}"
            stored_path.write_bytes(data)

            metadata = DocumentMetadata(
                id=document_id,
                filename=safe_name,
                size_bytes=len(data),
                content_type=resolved_mime,
                content_hash=content_hash,
                page_count=page_count,
                chunk_count=len(chunks),
                created_at=datetime.now(UTC),
            )
            await self._vector_store.add_document(metadata, chunks, embeddings)

            logger.info(
                "Document ingested",
                extra={
                    "document_id": document_id,
                    "doc_filename": safe_name,
                    "chunk_count": len(chunks),
                },
            )
            return UploadFileResult(filename=safe_name, status="ready", document=metadata)

        except IngestionValidationError as exc:
            logger.warning(
                "Document upload rejected",
                extra={"doc_filename": display_name, "error_code": exc.code},
            )
            return UploadFileResult(
                filename=display_name,
                status="failed",
                reason=exc.message,
            )

    async def delete_document(self, document_id: str) -> tuple[bool, int]:
        deleted, removed_chunks = await self._vector_store.delete_document(document_id)
        if deleted:
            for ext in ALLOWED_EXTENSIONS:
                candidate = self._upload_dir / f"{document_id}{ext}"
                if candidate.exists():
                    candidate.unlink(missing_ok=True)
            logger.info(
                "Document deleted",
                extra={"document_id": document_id, "removed_chunks": removed_chunks},
            )
        return deleted, removed_chunks
