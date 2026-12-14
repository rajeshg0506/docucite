from __future__ import annotations

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status

from app.config import Settings
from app.dependencies import get_ingestion_service, get_settings, get_vector_store
from app.schemas import (
    DeleteDocumentResponse,
    DocumentListResponse,
    UploadDocumentsResponse,
    UploadFileResult,
)
from app.services.ingestion import IngestionService
from app.services.vector_store import VectorStore

router = APIRouter(prefix="/api/documents", tags=["documents"])


def _status_code_for_reason(reason: str | None) -> int:
    msg = (reason or "").lower()
    if "size limit" in msg:
        return status.HTTP_413_CONTENT_TOO_LARGE
    if "unsupported file type" in msg or "mime type" in msg or "does not match" in msg:
        return status.HTTP_415_UNSUPPORTED_MEDIA_TYPE
    return status.HTTP_400_BAD_REQUEST


@router.get("", response_model=DocumentListResponse)
async def list_documents(
    vector_store: VectorStore = Depends(get_vector_store),
) -> DocumentListResponse:
    """List all indexed documents ordered by upload time descending."""
    docs = await vector_store.list_documents()
    return DocumentListResponse(documents=docs)


@router.post("", response_model=UploadDocumentsResponse)
async def upload_documents(
    files: list[UploadFile] = File(...),
    settings: Settings = Depends(get_settings),
    ingestion: IngestionService = Depends(get_ingestion_service),
) -> UploadDocumentsResponse:
    """Upload and index one or more documents (.pdf, .txt, .md, .docx)."""
    if not files:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No files were provided.",
        )

    if len(files) > settings.max_files_per_request:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"At most {settings.max_files_per_request} files may be uploaded per request.",
        )

    results: list[UploadFileResult] = []
    max_read_bytes = settings.max_file_size_bytes + 1

    for upload in files:
        try:
            data = await upload.read(max_read_bytes)
            result = await ingestion.ingest_file(
                raw_filename=upload.filename,
                content_type=upload.content_type,
                data=data,
            )
            results.append(result)
        finally:
            await upload.close()

    if len(results) == 1 and results[0].status == "failed":
        raise HTTPException(
            status_code=_status_code_for_reason(results[0].reason),
            detail=results[0].reason or "File upload failed validation.",
        )

    return UploadDocumentsResponse(results=results)


@router.delete("/{document_id}", response_model=DeleteDocumentResponse)
async def delete_document(
    document_id: str,
    ingestion: IngestionService = Depends(get_ingestion_service),
) -> DeleteDocumentResponse:
    """Delete a document and remove all of its indexed chunks."""
    deleted, removed_chunks = await ingestion.delete_document(document_id)
    if not deleted:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document not found.",
        )
    return DeleteDocumentResponse(
        id=document_id,
        deleted=True,
        removed_chunks=removed_chunks,
    )
