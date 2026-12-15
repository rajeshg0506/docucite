from __future__ import annotations

import asyncio
import sqlite3
import threading
from dataclasses import dataclass
from datetime import datetime
from pathlib import Path
from typing import Protocol

import chromadb

from app.schemas import DocumentMetadata
from app.services.chunking import TextChunk


@dataclass(frozen=True, slots=True)
class RetrievedChunk:
    """Candidate chunk returned from vector similarity search."""

    document_id: str
    filename: str
    page: int | None
    chunk_index: int
    text: str
    score: float
    embedding: list[float]


class VectorStore(Protocol):
    """Protocol for persistent document registry and vector similarity search."""

    def is_ready(self) -> bool: ...

    async def list_documents(self) -> list[DocumentMetadata]: ...

    async def find_by_hash(self, content_hash: str) -> DocumentMetadata | None: ...

    async def add_document(
        self,
        metadata: DocumentMetadata,
        chunks: list[TextChunk],
        embeddings: list[list[float]],
    ) -> None: ...

    async def delete_document(self, document_id: str) -> tuple[bool, int]: ...

    async def query(
        self,
        query_embedding: list[float],
        top_k: int,
        document_ids: list[str] | None = None,
    ) -> list[RetrievedChunk]: ...


class ChromaVectorStore:
    """Chroma persistent vector store paired with a SQLite document metadata registry."""

    def __init__(self, persist_dir: Path, collection_name: str = "documents") -> None:
        self._persist_dir = persist_dir
        self._persist_dir.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()

        self._client = chromadb.PersistentClient(path=str(self._persist_dir))
        self._collection = self._client.get_or_create_collection(
            name=collection_name,
            metadata={"hnsw:space": "cosine"},
        )

        self._db_path = self._persist_dir / "registry.db"
        self._conn = sqlite3.connect(self._db_path, check_same_thread=False)
        self._conn.row_factory = sqlite3.Row
        self._init_schema()

    def _init_schema(self) -> None:
        with self._lock, self._conn:
            self._conn.execute(
                """
                CREATE TABLE IF NOT EXISTS documents (
                    id TEXT PRIMARY KEY,
                    filename TEXT NOT NULL,
                    size_bytes INTEGER NOT NULL,
                    content_type TEXT NOT NULL,
                    content_hash TEXT NOT NULL UNIQUE,
                    page_count INTEGER,
                    chunk_count INTEGER NOT NULL,
                    created_at TEXT NOT NULL
                )
                """
            )

    def close(self) -> None:
        with self._lock:
            self._conn.close()

    def is_ready(self) -> bool:
        try:
            with self._lock:
                self._conn.execute("SELECT 1").fetchone()
            return True
        except Exception:
            return False

    @staticmethod
    def _row_to_metadata(row: sqlite3.Row) -> DocumentMetadata:
        return DocumentMetadata(
            id=row["id"],
            filename=row["filename"],
            size_bytes=row["size_bytes"],
            content_type=row["content_type"],
            content_hash=row["content_hash"],
            page_count=row["page_count"],
            chunk_count=row["chunk_count"],
            created_at=datetime.fromisoformat(row["created_at"]),
        )

    def _list_documents_sync(self) -> list[DocumentMetadata]:
        with self._lock:
            rows = self._conn.execute("SELECT * FROM documents ORDER BY created_at DESC").fetchall()
        return [self._row_to_metadata(row) for row in rows]

    async def list_documents(self) -> list[DocumentMetadata]:
        return await asyncio.to_thread(self._list_documents_sync)

    def _find_by_hash_sync(self, content_hash: str) -> DocumentMetadata | None:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM documents WHERE content_hash = ?",
                (content_hash,),
            ).fetchone()
        return self._row_to_metadata(row) if row is not None else None

    async def find_by_hash(self, content_hash: str) -> DocumentMetadata | None:
        return await asyncio.to_thread(self._find_by_hash_sync, content_hash)

    def _add_document_sync(
        self,
        metadata: DocumentMetadata,
        chunks: list[TextChunk],
        embeddings: list[list[float]],
    ) -> None:
        ids = [f"{metadata.id}:{chunk.chunk_index}" for chunk in chunks]
        documents = [chunk.text for chunk in chunks]
        metadatas = [
            {
                "document_id": chunk.document_id,
                "filename": chunk.filename,
                "page": chunk.page if chunk.page is not None else -1,
                "chunk_index": chunk.chunk_index,
                "content_hash": chunk.content_hash,
            }
            for chunk in chunks
        ]

        with self._lock:
            self._collection.upsert(
                ids=ids,
                embeddings=embeddings,
                documents=documents,
                metadatas=metadatas,
            )
            with self._conn:
                self._conn.execute(
                    """
                    INSERT INTO documents (
                        id, filename, size_bytes, content_type,
                        content_hash, page_count, chunk_count, created_at
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        metadata.id,
                        metadata.filename,
                        metadata.size_bytes,
                        metadata.content_type,
                        metadata.content_hash,
                        metadata.page_count,
                        metadata.chunk_count,
                        metadata.created_at.isoformat(),
                    ),
                )

    async def add_document(
        self,
        metadata: DocumentMetadata,
        chunks: list[TextChunk],
        embeddings: list[list[float]],
    ) -> None:
        await asyncio.to_thread(self._add_document_sync, metadata, chunks, embeddings)

    def _delete_document_sync(self, document_id: str) -> tuple[bool, int]:
        with self._lock:
            row = self._conn.execute(
                "SELECT chunk_count FROM documents WHERE id = ?",
                (document_id,),
            ).fetchone()
            if row is None:
                return False, 0

            existing = self._collection.get(where={"document_id": document_id}, include=[])
            chunk_ids = existing.get("ids") or []
            if chunk_ids:
                self._collection.delete(ids=chunk_ids)

            with self._conn:
                self._conn.execute("DELETE FROM documents WHERE id = ?", (document_id,))
            return True, len(chunk_ids) or int(row["chunk_count"])

    async def delete_document(self, document_id: str) -> tuple[bool, int]:
        return await asyncio.to_thread(self._delete_document_sync, document_id)

    def _query_sync(
        self,
        query_embedding: list[float],
        top_k: int,
        document_ids: list[str] | None = None,
    ) -> list[RetrievedChunk]:
        where_filter: dict | None = None
        if document_ids is not None:
            unique_ids = [doc_id for doc_id in dict.fromkeys(document_ids) if doc_id]
            if not unique_ids:
                return []
            where_filter = (
                {"document_id": unique_ids[0]}
                if len(unique_ids) == 1
                else {"document_id": {"$in": unique_ids}}
            )

        with self._lock:
            total = self._collection.count()
            if total == 0:
                return []
            if where_filter is not None:
                matching = self._collection.get(where=where_filter, include=[])
                matching_count = len(matching.get("ids") or [])
                if matching_count == 0:
                    return []
                n_results = min(top_k, matching_count)
                result = self._collection.query(
                    query_embeddings=[query_embedding],
                    n_results=n_results,
                    where=where_filter,
                    include=["documents", "metadatas", "distances", "embeddings"],
                )
            else:
                n_results = min(top_k, total)
                result = self._collection.query(
                    query_embeddings=[query_embedding],
                    n_results=n_results,
                    include=["documents", "metadatas", "distances", "embeddings"],
                )

        docs = (result.get("documents") or [[]])[0]
        metas = (result.get("metadatas") or [[]])[0]
        distances = (result.get("distances") or [[]])[0]
        embeddings = (result.get("embeddings") or [[]])[0]

        retrieved: list[RetrievedChunk] = []
        for idx, text in enumerate(docs):
            meta = metas[idx] if idx < len(metas) else {}
            distance = float(distances[idx]) if idx < len(distances) else 1.0
            similarity = max(0.0, min(1.0, 1.0 - distance))
            raw_page = meta.get("page", -1)
            page = int(raw_page) if isinstance(raw_page, int) and raw_page > 0 else None
            emb_raw = embeddings[idx] if idx < len(embeddings) else []
            emb = [float(x) for x in emb_raw]

            retrieved.append(
                RetrievedChunk(
                    document_id=str(meta.get("document_id", "")),
                    filename=str(meta.get("filename", "")),
                    page=page,
                    chunk_index=int(meta.get("chunk_index", 0)),
                    text=str(text),
                    score=similarity,
                    embedding=emb,
                )
            )

        return retrieved

    async def query(
        self,
        query_embedding: list[float],
        top_k: int,
        document_ids: list[str] | None = None,
    ) -> list[RetrievedChunk]:
        return await asyncio.to_thread(self._query_sync, query_embedding, top_k, document_ids)

    def _get_document_chunks_sync(
        self, document_id: str, limit: int = 40
    ) -> tuple[DocumentMetadata | None, list[RetrievedChunk], int]:
        with self._lock:
            row = self._conn.execute(
                "SELECT * FROM documents WHERE id = ?",
                (document_id,),
            ).fetchone()
            if row is None:
                return None, [], 0
            metadata = self._row_to_metadata(row)
            result = self._collection.get(
                where={"document_id": document_id},
                include=["documents", "metadatas"],
            )

        docs = result.get("documents") or []
        metas = result.get("metadatas") or []
        chunks: list[RetrievedChunk] = []
        for idx, text in enumerate(docs):
            meta = metas[idx] if idx < len(metas) else {}
            raw_page = meta.get("page", -1)
            page = int(raw_page) if isinstance(raw_page, int) and raw_page > 0 else None
            chunks.append(
                RetrievedChunk(
                    document_id=str(meta.get("document_id", document_id)),
                    filename=str(meta.get("filename", metadata.filename)),
                    page=page,
                    chunk_index=int(meta.get("chunk_index", 0)),
                    text=str(text),
                    score=1.0,
                    embedding=[],
                )
            )
        chunks.sort(key=lambda c: c.chunk_index)
        return metadata, chunks[:limit], len(chunks)

    async def get_document_chunks(
        self, document_id: str, limit: int = 40
    ) -> tuple[DocumentMetadata | None, list[RetrievedChunk], int]:
        return await asyncio.to_thread(self._get_document_chunks_sync, document_id, limit)

    def _get_leading_chunks_sync(self, limit: int) -> list[RetrievedChunk]:
        with self._lock:
            total = self._collection.count()
            if total == 0:
                return []
            result = self._collection.get(
                include=["documents", "metadatas", "embeddings"],
            )

        docs = result.get("documents") or []
        metas = result.get("metadatas") or []
        embeddings = result.get("embeddings") or []

        chunks: list[RetrievedChunk] = []
        for idx, text in enumerate(docs):
            meta = metas[idx] if idx < len(metas) else {}
            raw_page = meta.get("page", -1)
            page = int(raw_page) if isinstance(raw_page, int) and raw_page > 0 else None
            emb_raw = embeddings[idx] if idx < len(embeddings) else []
            chunks.append(
                RetrievedChunk(
                    document_id=str(meta.get("document_id", "")),
                    filename=str(meta.get("filename", "")),
                    page=page,
                    chunk_index=int(meta.get("chunk_index", 0)),
                    text=str(text),
                    score=0.75,
                    embedding=[float(x) for x in emb_raw],
                )
            )

        chunks.sort(key=lambda c: (c.document_id, c.chunk_index))
        return chunks[:limit]

    async def get_leading_chunks(self, limit: int) -> list[RetrievedChunk]:
        return await asyncio.to_thread(self._get_leading_chunks_sync, limit)
