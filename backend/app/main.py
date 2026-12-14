from __future__ import annotations

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException, Request, status
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from app.api.chat import router as chat_router
from app.api.documents import router as documents_router
from app.api.health import router as health_router
from app.config import Settings
from app.dependencies import SlidingWindowRateLimiter
from app.logging import configure_logging
from app.schemas import ErrorDetail, ErrorResponse
from app.services.embeddings import EmbeddingProvider, SentenceTransformerEmbeddingProvider
from app.services.generation import GeminiLLMClient, LLMClient
from app.services.vector_store import ChromaVectorStore, VectorStore

logger = logging.getLogger(__name__)


def create_app(
    settings: Settings | None = None,
    *,
    embeddings: EmbeddingProvider | None = None,
    vector_store: VectorStore | None = None,
    llm_client: LLMClient | None = None,
) -> FastAPI:
    """Create and configure the FastAPI application instance."""
    resolved_settings = settings or Settings()
    configure_logging(resolved_settings.log_level)

    @asynccontextmanager
    async def lifespan(application: FastAPI):
        resolved_settings.chroma_persist_dir.mkdir(parents=True, exist_ok=True)
        resolved_settings.upload_dir.mkdir(parents=True, exist_ok=True)

        active_store = vector_store or ChromaVectorStore(
            persist_dir=resolved_settings.chroma_persist_dir,
            collection_name=resolved_settings.chroma_collection_name,
        )
        active_embeddings = embeddings or await asyncio.to_thread(
            SentenceTransformerEmbeddingProvider,
            resolved_settings.embedding_model,
        )
        active_llm = llm_client or GeminiLLMClient(resolved_settings)
        rate_limiter = SlidingWindowRateLimiter(
            max_requests=resolved_settings.rate_limit_requests,
            window_seconds=resolved_settings.rate_limit_window_seconds,
        )

        application.state.settings = resolved_settings
        application.state.vector_store = active_store
        application.state.embeddings = active_embeddings
        application.state.llm_client = active_llm
        application.state.rate_limiter = rate_limiter

        logger.info(
            "Backend services initialized",
            extra={
                "llm_model": resolved_settings.llm_model,
                "embedding_model": resolved_settings.embedding_model,
            },
        )
        try:
            yield
        finally:
            if hasattr(active_llm, "aclose"):
                await active_llm.aclose()
            if hasattr(active_store, "close"):
                active_store.close()
            logger.info("Backend services shut down")

    application = FastAPI(
        title=resolved_settings.app_name,
        version="0.1.0",
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=resolved_settings.cors_origin_list,
        allow_credentials=False,
        allow_methods=["GET", "POST", "DELETE", "OPTIONS"],
        allow_headers=["Content-Type", "Accept"],
    )

    @application.exception_handler(HTTPException)
    async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
        message = exc.detail if isinstance(exc.detail, str) else "Request failed."
        payload = ErrorResponse(
            error=ErrorDetail(
                code=f"HTTP_{exc.status_code}",
                message=message,
            )
        )
        return JSONResponse(status_code=exc.status_code, content=payload.model_dump())

    @application.exception_handler(RequestValidationError)
    async def validation_exception_handler(
        _request: Request, exc: RequestValidationError
    ) -> JSONResponse:
        first_err = exc.errors()[0] if exc.errors() else {}
        loc = ".".join(str(part) for part in first_err.get("loc", []))
        msg = first_err.get("msg", "Invalid request parameters.")
        detail = f"{loc}: {msg}" if loc else msg
        payload = ErrorResponse(
            error=ErrorDetail(
                code="VALIDATION_ERROR",
                message="Invalid request payload.",
                detail=detail,
            )
        )
        return JSONResponse(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            content=payload.model_dump(),
        )

    @application.exception_handler(Exception)
    async def unhandled_exception_handler(_request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Unhandled server error", extra={"error_type": type(exc).__name__})
        payload = ErrorResponse(
            error=ErrorDetail(
                code="INTERNAL_SERVER_ERROR",
                message="An unexpected server error occurred.",
            )
        )
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content=payload.model_dump(),
        )

    application.include_router(health_router)
    application.include_router(documents_router)
    application.include_router(chat_router)

    return application


app = create_app()
