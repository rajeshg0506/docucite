from __future__ import annotations

import logging
import re
from typing import TYPE_CHECKING

import numpy as np

from app.config import Settings
from app.schemas import ChatHistoryMessage, SourcePassage
from app.services.embeddings import EmbeddingProvider
from app.services.vector_store import RetrievedChunk, VectorStore

if TYPE_CHECKING:
    from app.services.generation import LLMClient

logger = logging.getLogger(__name__)

_FOLLOW_UP_PRONOUNS_RE = re.compile(
    r"\b(it|its|they|them|their|theirs|this|that|these|those|he|she|his|her|former|latter|same|above)\b",
    re.IGNORECASE,
)
_FOLLOW_UP_PREFIX_RE = re.compile(
    r"^(what about|how about|and\b|also\b|why\b|explain|elaborate|more on|"
    r"tell me more|can you clarify)",
    re.IGNORECASE,
)
_FOLLOW_UP_FORMAT_RE = re.compile(
    r"\b(the details|in tables?|as a table|bullet points?|in bullets|"
    r"format|simplify|shorter|longer|expand on|elaborate on)\b",
    re.IGNORECASE,
)
_DOC_OVERVIEW_RE = re.compile(
    r"\b(topics|summarize|summary|overview|contents|sections|what is (in )?(this|the) "
    r"(document|pdf|file))\b",
    re.IGNORECASE,
)


def _cosine_similarity(vec_a: list[float], vec_b: list[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    a = np.asarray(vec_a, dtype=np.float32)
    b = np.asarray(vec_b, dtype=np.float32)
    denom = float(np.linalg.norm(a) * np.linalg.norm(b))
    if denom <= 1e-12:
        return 0.0
    return float(np.dot(a, b) / denom)


def _heuristic_rewrite(
    query: str,
    history: list[ChatHistoryMessage],
    history_turns: int,
) -> str:
    clean_query = query.strip()
    if not history:
        return clean_query

    recent_users = [
        msg.content.strip()
        for msg in history[-(history_turns * 2) :]
        if msg.role == "user" and msg.content.strip()
    ]
    if not recent_users:
        return clean_query

    word_count = len(clean_query.split())
    has_pronoun_ref = bool(_FOLLOW_UP_PRONOUNS_RE.search(clean_query))
    has_followup_prefix = bool(_FOLLOW_UP_PREFIX_RE.search(clean_query))
    has_format_ref = bool(_FOLLOW_UP_FORMAT_RE.search(clean_query))
    is_fragment = word_count <= 2 and not re.match(
        r"^(what|who|where|when|why|how|is|are|can|does|do)\b",
        clean_query,
        re.IGNORECASE,
    )
    if not (has_pronoun_ref or has_followup_prefix or has_format_ref or is_fragment):
        return clean_query

    last_user_question = recent_users[-1]
    return f"{last_user_question} {clean_query}"


def select_mmr(
    candidates: list[RetrievedChunk],
    *,
    final_k: int,
    lambda_mult: float,
) -> list[RetrievedChunk]:
    """Select up to final_k diverse passages using Maximal Marginal Relevance."""
    if not candidates:
        return []
    if len(candidates) <= final_k:
        return sorted(candidates, key=lambda c: c.score, reverse=True)

    remaining = list(range(len(candidates)))
    selected_indices: list[int] = []

    # Start with highest query-similarity candidate
    best_first = max(remaining, key=lambda idx: candidates[idx].score)
    selected_indices.append(best_first)
    remaining.remove(best_first)

    while remaining and len(selected_indices) < final_k:
        best_idx = remaining[0]
        best_mmr = float("-inf")

        for idx in remaining:
            relevance = candidates[idx].score
            max_redundancy = max(
                _cosine_similarity(candidates[idx].embedding, candidates[sel].embedding)
                for sel in selected_indices
            )
            mmr_score = lambda_mult * relevance - (1.0 - lambda_mult) * max_redundancy
            if mmr_score > best_mmr:
                best_mmr = mmr_score
                best_idx = idx

        selected_indices.append(best_idx)
        remaining.remove(best_idx)

    return [candidates[idx] for idx in selected_indices]


class RetrievalService:
    """Handles query rewriting, similarity filtering, and MMR diversity re-ranking."""

    def __init__(
        self,
        *,
        settings: Settings,
        embeddings: EmbeddingProvider,
        vector_store: VectorStore,
        llm_client: LLMClient | None = None,
    ) -> None:
        self._settings = settings
        self._embeddings = embeddings
        self._vector_store = vector_store
        self._llm_client = llm_client

    async def rewrite_query(
        self,
        query: str,
        history: list[ChatHistoryMessage],
    ) -> str:
        mode = self._settings.query_rewrite_mode
        clean_query = query.strip()
        if mode == "off" or not history:
            return clean_query

        if mode == "llm" and self._llm_client is not None:
            try:
                recent = history[-(self._settings.rewrite_history_turns * 2) :]
                rewritten = await self._llm_client.rewrite_query(clean_query, recent)
                if rewritten.strip():
                    return rewritten.strip()
            except Exception:
                logger.warning("LLM query rewrite failed; falling back to heuristic")

        return _heuristic_rewrite(
            clean_query,
            history,
            history_turns=self._settings.rewrite_history_turns,
        )

    async def retrieve(
        self,
        query: str,
        history: list[ChatHistoryMessage] | None = None,
        document_ids: list[str] | None = None,
    ) -> list[SourcePassage]:
        effective_query = await self.rewrite_query(query, history or [])
        query_embedding = await self._embeddings.embed_query(effective_query)

        if document_ids is not None:
            candidates = await self._vector_store.query(
                query_embedding,
                top_k=self._settings.retrieval_top_k,
                document_ids=document_ids,
            )
        else:
            candidates = await self._vector_store.query(
                query_embedding,
                top_k=self._settings.retrieval_top_k,
            )

        threshold = self._settings.similarity_threshold
        filtered = [c for c in candidates if c.score >= threshold]

        if document_ids is None and _DOC_OVERVIEW_RE.search(effective_query):
            get_leading = getattr(self._vector_store, "get_leading_chunks", None)
            if callable(get_leading):
                leading = await get_leading(self._settings.retrieval_final_k)
                seen = {(c.document_id, c.chunk_index) for c in leading}
                combined = list(leading) + [
                    c for c in filtered if (c.document_id, c.chunk_index) not in seen
                ]
                if combined:
                    selected = combined[: self._settings.retrieval_final_k]
                    return [
                        SourcePassage(
                            index=idx,
                            document_id=chunk.document_id,
                            filename=chunk.filename,
                            page=chunk.page,
                            chunk_index=chunk.chunk_index,
                            score=round(chunk.score, 4),
                            text=chunk.text,
                        )
                        for idx, chunk in enumerate(selected, start=1)
                    ]

        if not filtered:
            return []

        selected = select_mmr(
            filtered,
            final_k=self._settings.retrieval_final_k,
            lambda_mult=self._settings.mmr_lambda,
        )

        return [
            SourcePassage(
                index=idx,
                document_id=chunk.document_id,
                filename=chunk.filename,
                page=chunk.page,
                chunk_index=chunk.chunk_index,
                score=round(chunk.score, 4),
                text=chunk.text,
            )
            for idx, chunk in enumerate(selected, start=1)
        ]
