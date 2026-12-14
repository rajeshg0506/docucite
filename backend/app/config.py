from __future__ import annotations

from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables and .env files."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "DocuCite"
    app_env: str = "development"
    host: str = "0.0.0.0"
    port: int = 8000
    log_level: str = "INFO"

    # Gemini LLM settings
    gemini_api_key: str = ""
    llm_model: str = "gemini-3.5-flash-lite"
    llm_max_tokens: int = Field(default=1024, ge=64, le=8192)
    llm_temperature: float = Field(default=0.1, ge=0.0, le=1.0)

    # Embeddings and Chroma settings
    embedding_model: str = "all-MiniLM-L6-v2"
    chroma_persist_dir: Path = Path("./data/chroma")
    chroma_collection_name: str = "documents"
    upload_dir: Path = Path("./data/uploads")

    # Ingestion and chunking settings
    max_file_size_mb: int = Field(default=20, ge=1, le=200)
    max_files_per_request: int = Field(default=10, ge=1, le=50)
    chunk_size_tokens: int = Field(default=500, ge=50, le=2000)
    chunk_overlap_ratio: float = Field(default=0.15, ge=0.0, le=0.5)

    # Retrieval settings
    retrieval_top_k: int = Field(default=8, ge=1, le=50)
    retrieval_final_k: int = Field(default=4, ge=1, le=20)
    mmr_lambda: float = Field(default=0.7, ge=0.0, le=1.0)
    similarity_threshold: float = Field(default=0.25, ge=0.0, le=1.0)
    allow_general_knowledge: bool = True
    query_rewrite_mode: Literal["off", "heuristic", "llm"] = "heuristic"
    rewrite_history_turns: int = Field(default=4, ge=1, le=20)

    # Security and rate limiting
    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:3000"
    rate_limit_requests: int = Field(default=20, ge=1, le=1000)
    rate_limit_window_seconds: int = Field(default=60, ge=1, le=3600)

    @property
    def max_file_size_bytes(self) -> int:
        return self.max_file_size_mb * 1024 * 1024

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @field_validator("query_rewrite_mode", mode="before")
    @classmethod
    def _normalize_rewrite_mode(cls, value: str) -> str:
        return value.strip().lower() if isinstance(value, str) else value
