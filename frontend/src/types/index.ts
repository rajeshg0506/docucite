export interface HealthResponse {
  status: "ok" | "degraded";
  vector_store_ready: boolean;
  document_count: number;
  model: string;
  embedding_model: string;
}

export interface DocumentMetadata {
  id: string;
  filename: string;
  size_bytes: number;
  content_type: string;
  content_hash: string;
  page_count: number | null;
  chunk_count: number;
  created_at: string;
}

export interface DocumentPreviewChunk {
  chunk_index: number;
  page: number | null;
  text: string;
}

export interface DocumentPreviewResponse {
  document: DocumentMetadata;
  chunks: DocumentPreviewChunk[];
  total_chunks: number;
}

export interface UploadFileResult {
  filename: string;
  status: "ready" | "duplicate" | "failed";
  document: DocumentMetadata | null;
  reason: string | null;
}

export interface UploadQueueItem {
  id: string;
  filename: string;
  sizeBytes: number;
  status: "uploading" | "indexing" | "ready" | "duplicate" | "failed";
  progress: number;
  reason?: string;
}

export interface SourcePassage {
  index: number;
  document_id: string;
  filename: string;
  page: number | null;
  chunk_index: number;
  score: number;
  text: string;
}

export type AnswerMode = "hybrid" | "strict";
export type DetailLevel = "concise" | "detailed";
export type FeedbackVote = "up" | "down";

export interface ChatHistoryMessage {
  role: "user" | "assistant";
  content: string;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  sources: SourcePassage[];
  grounded?: boolean;
  isStreaming?: boolean;
  error?: string;
  feedback?: FeedbackVote;
}

export interface SavedConversation {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
  messages: ChatMessage[];
}

export interface ApiErrorPayload {
  error?: {
    code?: string;
    message?: string;
    detail?: string | null;
  };
}
