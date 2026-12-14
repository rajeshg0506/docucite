from __future__ import annotations

import asyncio
from typing import Protocol


class EmbeddingProvider(Protocol):
    """Protocol for embedding text chunks and queries."""

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        """Embed a batch of document passages."""
        ...

    async def embed_query(self, text: str) -> list[float]:
        """Embed a single user query."""
        ...


class SentenceTransformerEmbeddingProvider:
    """Local sentence-transformers embedding provider running off the event loop."""

    def __init__(self, model_name: str = "all-MiniLM-L6-v2") -> None:
        from sentence_transformers import SentenceTransformer

        self._model_name = model_name
        self._model = SentenceTransformer(model_name)

    def _encode_sync(self, texts: list[str]) -> list[list[float]]:
        vectors = self._model.encode(
            texts,
            normalize_embeddings=True,
            convert_to_numpy=True,
            show_progress_bar=False,
        )
        return [vec.tolist() for vec in vectors]

    async def embed_documents(self, texts: list[str]) -> list[list[float]]:
        if not texts:
            return []
        return await asyncio.to_thread(self._encode_sync, texts)

    async def embed_query(self, text: str) -> list[float]:
        vectors = await asyncio.to_thread(self._encode_sync, [text])
        return vectors[0]
