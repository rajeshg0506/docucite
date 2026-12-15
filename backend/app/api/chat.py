from __future__ import annotations

import asyncio
import inspect
import json
import logging
from collections.abc import AsyncIterator

from fastapi import APIRouter, Depends, Request, status
from fastapi.responses import JSONResponse, StreamingResponse

from app.config import Settings
from app.dependencies import (
    SlidingWindowRateLimiter,
    get_llm_client,
    get_rate_limiter,
    get_retrieval_service,
    get_settings,
)
from app.schemas import ChatRequest, ErrorDetail, ErrorResponse
from app.services.generation import NOT_FOUND_ANSWER, LLMClient
from app.services.retrieval import RetrievalService

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["chat"])


def _sse_event(event: str, payload: dict) -> str:
    return f"event: {event}\ndata: {json.dumps(payload)}\n\n"


def _client_ip(request: Request) -> str:
    forwarded = request.headers.get("x-forwarded-for")
    if forwarded:
        first = forwarded.split(",", 1)[0].strip()
        if first:
            return first
    if request.client and request.client.host:
        return request.client.host
    return "unknown"


@router.post("/chat")
async def chat_stream(
    body: ChatRequest,
    request: Request,
    settings: Settings = Depends(get_settings),
    retrieval: RetrievalService = Depends(get_retrieval_service),
    llm_client: LLMClient = Depends(get_llm_client),
    rate_limiter: SlidingWindowRateLimiter = Depends(get_rate_limiter),
):
    """Retrieve grounded passages and stream a cited answer via Server-Sent Events."""
    allowed, retry_after = rate_limiter.check(_client_ip(request))
    if not allowed:
        error_payload = ErrorResponse(
            error=ErrorDetail(
                code="RATE_LIMIT_EXCEEDED",
                message="Too many chat requests. Please wait before sending another message.",
                detail=f"Retry after {retry_after} seconds.",
            )
        )
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content=error_payload.model_dump(),
            headers={"Retry-After": str(retry_after)},
        )

    async def event_stream() -> AsyncIterator[str]:
        token_stream: AsyncIterator[str] | None = None
        try:
            sources = await retrieval.retrieve(
                body.message,
                body.history,
                document_ids=body.document_ids,
            )
            if await request.is_disconnected():
                return

            yield _sse_event(
                "sources",
                {"sources": [source.model_dump() for source in sources]},
            )

            allow_general = (
                settings.allow_general_knowledge if body.mode is None else (body.mode == "hybrid")
            )
            if not sources and not allow_general:
                yield _sse_event("token", {"token": NOT_FOUND_ANSWER})
                yield _sse_event("done", {"grounded": False})
                return

            stream_kwargs: dict = {
                "query": body.message,
                "sources": sources,
                "history": body.history,
            }
            sig = inspect.signature(llm_client.stream_answer)
            if "allow_general_knowledge" in sig.parameters:
                stream_kwargs["allow_general_knowledge"] = allow_general
            if "detail_level" in sig.parameters:
                stream_kwargs["detail_level"] = body.detail_level

            token_stream = llm_client.stream_answer(**stream_kwargs)
            async for token in token_stream:
                if await request.is_disconnected():
                    logger.info("Client disconnected during chat stream")
                    return
                yield _sse_event("token", {"token": token})

            yield _sse_event("done", {"grounded": bool(sources)})

        except asyncio.CancelledError:
            logger.info("Chat stream cancelled")
            raise
        except Exception as exc:
            logger.exception(
                "Error during chat generation",
                extra={"error_type": type(exc).__name__},
            )
            yield _sse_event(
                "error",
                {
                    "code": "GENERATION_ERROR",
                    "message": "Unable to generate a response right now. Please try again.",
                },
            )
            yield _sse_event("done", {"grounded": False})
        finally:
            if token_stream is not None and hasattr(token_stream, "aclose"):
                await token_stream.aclose()

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
