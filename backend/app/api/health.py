from __future__ import annotations

from fastapi import APIRouter, Depends

from app.config import Settings
from app.dependencies import get_settings, get_vector_store
from app.schemas import HealthResponse
from app.services.vector_store import VectorStore

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health_check(
    settings: Settings = Depends(get_settings),
    vector_store: VectorStore = Depends(get_vector_store),
) -> HealthResponse:
    """Return service readiness, document count, and active model names."""
    ready = vector_store.is_ready()
    documents = await vector_store.list_documents() if ready else []
    return HealthResponse(
        status="ok" if ready else "degraded",
        vector_store_ready=ready,
        document_count=len(documents),
        model=settings.llm_model,
        embedding_model=settings.embedding_model,
    )
