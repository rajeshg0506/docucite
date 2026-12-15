# DocuCite — Grounded Document RAG Chatbot

A full-stack Retrieval-Augmented Generation (RAG) document chatbot built with **FastAPI**, **Chroma**, **sentence-transformers** (`all-MiniLM-L6-v2`), the **Google GenAI Python SDK**, and **React 18 + TypeScript + Vite + Tailwind CSS**.

Upload `.pdf`, `.txt`, `.md`, and `.docx` files, ask questions in a streaming chat interface, and inspect clickable `[1]`, `[2]` citations side-by-side against the exact source passages.

---

## Screenshots

| Desktop Light (Chat & Citation Panel) | Desktop Dark (Chat & Citation Panel) |
| --- | --- |
| ![Desktop Light](docs/screenshots/desktop-light-chat.png) | ![Desktop Dark](docs/screenshots/desktop-dark-chat.png) |

| Document Upload & Empty State | Server Error Banner |
| --- | --- |
| ![Desktop Upload](docs/screenshots/desktop-light-upload.png) | ![Error Banner](docs/screenshots/desktop-light-error.png) |

| Mobile Light (Chat) | Mobile Dark (Citation Bottom Sheet) |
| --- | --- |
| ![Mobile Light](docs/screenshots/mobile-light-chat.png) | ![Mobile Dark Citation](docs/screenshots/mobile-dark-citation.png) |

---

## Architecture

```mermaid
flowchart LR
    User["User Browser (React + Vite)"] -->|"POST /api/documents (Multipart)"| API["FastAPI Backend"]
    User -->|"POST /api/chat (SSE Stream)"| API
    User -->|"GET /api/documents, DELETE, /api/health"| API

    subgraph Backend ["FastAPI Services"]
        API --> Ingest["Ingestion & Validation\n(pypdf, python-docx, SHA-256)"]
        Ingest --> Chunk["Boundary-Aware Chunker\n(~500 tokens, 15% overlap)"]
        Chunk --> Embed["Embeddings\n(all-MiniLM-L6-v2)"]
        Embed --> Store["Chroma Vector Store +\nSQLite Registry"]

        API --> Retrieve["Retrieval Service\n(Query Rewrite -> Top-8 -> Threshold -> MMR-4)"]
        Retrieve --> Embed
        Retrieve --> Store
        Retrieve -->|"Passages found"| Gen["Gemini SDK Stream\n(Prompt-Injection Guarded)"]
        Retrieve -->|"0 passages pass threshold"| NotFound["Deterministic Not-Found\n(Skip LLM call)"]
        Gen -->|"SSE: sources, token, done"| API
        NotFound -->|"SSE: sources=[], token, done"| API
    end
```

---

## Quick Start

### 1. Configure Environment
```bash
cp .env.example .env
```
Set your `GEMINI_API_KEY` in `.env`. Never commit `.env` or expose the key to the frontend.

### 2. Run with Docker Compose
```bash
docker compose up --build
```
- App & API (proxied through Nginx): `http://localhost:3000` (backend port `8000` is internal to the Compose network)

### 3. Run Locally for Development

**Backend** (Python 3.12+):
```bash
cd backend
python -m venv .venv
# Linux/macOS: source .venv/bin/activate
# Windows PowerShell: .venv\Scripts\Activate.ps1
pip install -r requirements-dev.txt
# or: pip install -e ".[dev]"
uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
```

**Frontend** (Node 20+):
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`. Vite proxies `/api/*` requests to `http://127.0.0.1:8000`.

---

## Makefile & Windows Commands

On macOS/Linux use `make <target>`; on Windows without `make`, use `.\scripts\dev.ps1 <target>` or root `npm run <script>`:

| Target | PowerShell / npm equivalent | Action |
| --- | --- | --- |
| `make install` | `.\scripts\dev.ps1 install` / `npm run install:all` | Install backend dependencies (`requirements-dev.txt`) and frontend dependencies (`npm ci`) |
| `make dev` | `.\scripts\dev.ps1 dev` / `npm run dev` | Start backend (`uvicorn --reload`) and frontend (`vite`) concurrently |
| `make test` | `.\scripts\dev.ps1 test` / `npm test` | Run `pytest` (backend) and `vitest` (frontend) |
| `make lint` | `.\scripts\dev.ps1 lint` / `npm run lint` | Run `ruff check`, `ruff format --check`, `eslint`, and `prettier --check` |
| `make format` | `.\scripts\dev.ps1 format` / `npm run format` | Auto-format backend (`ruff`) and frontend (`prettier`) |
| `make build` | `.\scripts\dev.ps1 build` / `npm run build` | Build production frontend bundle and Docker images (if Docker is installed) |
| `make up` | `.\scripts\dev.ps1 up` / `npm run up` | Build and start the full stack with `docker compose up --build` |

---

## Configuration Reference

| Variable | Default | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | *(required)* | Google Gemini API key (server-side only) |
| `LLM_MODEL` | `gemini-3.5-flash-lite` | Gemini model identifier |
| `LLM_MAX_TOKENS` | `1024` | Max output tokens per answer |
| `LLM_TEMPERATURE` | `0.1` | Sampling temperature for grounded answers |
| `EMBEDDING_MODEL` | `all-MiniLM-L6-v2` | `sentence-transformers` embedding model |
| `CHROMA_PERSIST_DIR` | `./data/chroma` | Persistent directory for Chroma & metadata SQLite DB |
| `UPLOAD_DIR` | `./data/uploads` | Directory storing validated uploaded source files |
| `MAX_FILE_SIZE_MB` | `20` | Maximum allowed size per uploaded file |
| `MAX_FILES_PER_REQUEST` | `10` | Maximum files accepted in a single multipart request |
| `CHUNK_SIZE_TOKENS` | `500` | Target token count per document chunk |
| `CHUNK_OVERLAP_RATIO` | `0.15` | Fractional overlap carried between consecutive chunks |
| `RETRIEVAL_TOP_K` | `8` | Initial candidate chunks fetched by cosine similarity |
| `RETRIEVAL_FINAL_K` | `4` | Final diverse passages selected via MMR |
| `MMR_LAMBDA` | `0.7` | MMR relevance-vs-diversity weight (`0.0` to `1.0`) |
| `SIMILARITY_THRESHOLD` | `0.25` | Minimum cosine similarity score (`0.0` to `1.0`) to keep a chunk |
| `ALLOW_GENERAL_KNOWLEDGE` | `true` | Answer out-of-scope questions with general knowledge when `true`; strict document-only refusal when `false` |
| `QUERY_REWRITE_MODE` | `heuristic` | Follow-up query rewrite strategy: `off`, `heuristic`, or `llm` |
| `REWRITE_HISTORY_TURNS` | `4` | Recent conversation turns considered for follow-ups |
| `CORS_ORIGINS` | `http://localhost:5173,...` | Comma-separated allowed CORS origins |
| `RATE_LIMIT_REQUESTS` | `20` | Max `/api/chat` requests per client IP per window |
| `RATE_LIMIT_WINDOW_SECONDS` | `60` | Rate limit sliding window duration in seconds |
| `LOG_LEVEL` | `INFO` | Backend structured JSON log level |
| `VITE_API_BASE_URL` | *(empty)* | Optional frontend API origin override |

---

## API Reference

### `GET /api/health`
Returns server readiness, Chroma status, indexed document count, and configured model names.

### `GET /api/documents`
Returns `{ "documents": [...] }` ordered by upload timestamp descending.

### `POST /api/documents`
Multipart form upload (`files`) supporting `.pdf`, `.txt`, `.md`, `.docx`. Validates extension, MIME type, content signature, size, and SHA-256 deduplication. Returns `{ "results": [...] }` with per-file `ready`, `duplicate`, or `failed` statuses (single-file validation failures return `400`, `413`, or `415` JSON errors).

### `GET /api/documents/{id}/preview`
Returns metadata and ordered extracted text chunks (`chunks`, `total_chunks`) for a single indexed document.

### `DELETE /api/documents/{id}`
Deletes the document record, stored upload file, and all associated vector chunks from Chroma.

### `POST /api/chat`
Accepts `{ "message": "...", "history": [...], "document_ids": [...], "mode": "hybrid" | "strict", "detail_level": "detailed" | "concise" }` and streams `text/event-stream` (SSE) events:
1. `event: sources` — `{ "sources": [SourcePassage, ...] }` (always emitted first)
2. `event: token` — `{ "token": "..." }`
3. `event: error` — `{ "code": "...", "message": "..." }` (if generation fails)
4. `event: done` — `{ "grounded": true | false }`

If no passages meet `SIMILARITY_THRESHOLD`, the backend uses general knowledge when `ALLOW_GENERAL_KNOWLEDGE=true` (emitting `grounded: false`) or skips the Gemini call with a not-found message when `ALLOW_GENERAL_KNOWLEDGE=false`.

---

## Troubleshooting

- **First startup is slow**: `sentence-transformers` downloads `all-MiniLM-L6-v2` (~90 MB) on first boot and caches it inside `HF_HOME` (`/data/hf_cache` in Docker).
- **Empty PDF extraction**: Scanned image-only PDFs contain no embedded text layer; run OCR before uploading.
- **429 Too Many Requests on `/api/chat`**: Wait for `Retry-After` seconds or raise `RATE_LIMIT_REQUESTS` in `.env`.
- **Gemini API errors**: Verify `GEMINI_API_KEY` and `LLM_MODEL` in `.env`; restart the backend after updating environment variables.
