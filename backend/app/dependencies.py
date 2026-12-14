from __future__ import annotations

import threading
import time
from collections import defaultdict, deque

from fastapi import Request

from app.config import Settings
from app.services.embeddings import EmbeddingProvider
from app.services.generation import LLMClient
from app.services.ingestion import IngestionService
from app.services.retrieval import RetrievalService
from app.services.vector_store import VectorStore


class SlidingWindowRateLimiter:
    """Thread-safe in-memory per-IP sliding-window rate limiter."""

    def __init__(self, max_requests: int, window_seconds: int) -> None:
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._hits: dict[str, deque[float]] = defaultdict(deque)
        self._lock = threading.Lock()

    def check(self, key: str) -> tuple[bool, int]:
        """Record a request for key; returns (allowed, retry_after_seconds)."""
        now = time.monotonic()
        cutoff = now - self._window_seconds

        with self._lock:
            bucket = self._hits[key]
            while bucket and bucket[0] <= cutoff:
                bucket.popleft()

            if len(bucket) >= self._max_requests:
                oldest = bucket[0]
                retry_after = max(1, int(self._window_seconds - (now - oldest)) + 1)
                return False, retry_after

            bucket.append(now)
            return True, 0


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_vector_store(request: Request) -> VectorStore:
    return request.app.state.vector_store


def get_embeddings(request: Request) -> EmbeddingProvider:
    return request.app.state.embeddings


def get_llm_client(request: Request) -> LLMClient:
    return request.app.state.llm_client


def get_ingestion_service(request: Request) -> IngestionService:
    return IngestionService(
        settings=get_settings(request),
        embeddings=get_embeddings(request),
        vector_store=get_vector_store(request),
    )


def get_retrieval_service(request: Request) -> RetrievalService:
    return RetrievalService(
        settings=get_settings(request),
        embeddings=get_embeddings(request),
        vector_store=get_vector_store(request),
        llm_client=get_llm_client(request),
    )


def get_rate_limiter(request: Request) -> SlidingWindowRateLimiter:
    return request.app.state.rate_limiter
