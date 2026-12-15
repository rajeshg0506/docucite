import type {
  AnswerMode,
  ApiErrorPayload,
  ChatHistoryMessage,
  DetailLevel,
  DocumentMetadata,
  DocumentPreviewResponse,
  HealthResponse,
  SourcePassage,
  UploadFileResult,
} from "../types";

const API_BASE = (import.meta.env.VITE_API_BASE_URL ?? "").replace(/\/+$/, "");

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly detail?: string | null;

  constructor(status: number, code: string, message: string, detail?: string | null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
    this.detail = detail;
  }
}

async function parseErrorResponse(response: Response): Promise<ApiError> {
  try {
    const json = (await response.json()) as ApiErrorPayload;
    const err = json.error;
    return new ApiError(
      response.status,
      err?.code ?? `HTTP_${response.status}`,
      err?.message ?? response.statusText ?? "Request failed.",
      err?.detail
    );
  } catch {
    return new ApiError(
      response.status,
      `HTTP_${response.status}`,
      response.statusText || "Request failed."
    );
  }
}

export async function getHealth(): Promise<HealthResponse> {
  const res = await fetch(`${API_BASE}/api/health`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return (await res.json()) as HealthResponse;
}

export async function listDocuments(): Promise<DocumentMetadata[]> {
  const res = await fetch(`${API_BASE}/api/documents`, {
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  const data = (await res.json()) as { documents: DocumentMetadata[] };
  return data.documents;
}

export async function previewDocument(
  documentId: string,
  limit = 40
): Promise<DocumentPreviewResponse> {
  const res = await fetch(
    `${API_BASE}/api/documents/${encodeURIComponent(documentId)}/preview?limit=${limit}`,
    { headers: { Accept: "application/json" } }
  );
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
  return (await res.json()) as DocumentPreviewResponse;
}

export async function deleteDocument(documentId: string): Promise<void> {
  const res = await fetch(`${API_BASE}/api/documents/${encodeURIComponent(documentId)}`, {
    method: "DELETE",
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw await parseErrorResponse(res);
  }
}

export function uploadSingleDocument(
  file: File,
  callbacks: {
    onProgress?: (percent: number) => void;
    onIndexing?: () => void;
  } = {}
): Promise<UploadFileResult> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", `${API_BASE}/api/documents`);
    xhr.setRequestHeader("Accept", "application/json");

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        const pct = Math.min(99, Math.round((event.loaded / event.total) * 100));
        callbacks.onProgress?.(pct);
      }
    };

    xhr.upload.onload = () => {
      callbacks.onProgress?.(100);
      callbacks.onIndexing?.();
    };

    xhr.onload = () => {
      try {
        const parsed = JSON.parse(xhr.responseText || "{}");
        if (xhr.status >= 200 && xhr.status < 300) {
          const result = (parsed.results?.[0] ?? null) as UploadFileResult | null;
          if (!result) {
            reject(new ApiError(xhr.status, "INVALID_RESPONSE", "Unexpected server response."));
            return;
          }
          resolve(result);
          return;
        }
        const err = (parsed as ApiErrorPayload).error;
        reject(
          new ApiError(
            xhr.status,
            err?.code ?? `HTTP_${xhr.status}`,
            err?.message ?? "Upload failed.",
            err?.detail
          )
        );
      } catch {
        reject(new ApiError(xhr.status, `HTTP_${xhr.status}`, "Upload failed."));
      }
    };

    xhr.onerror = () => {
      reject(new ApiError(0, "NETWORK_ERROR", "Network error while uploading file."));
    };

    const formData = new FormData();
    formData.append("files", file);
    xhr.send(formData);
  });
}

export interface StreamChatCallbacks {
  signal: AbortSignal;
  onSources: (sources: SourcePassage[]) => void;
  onToken: (token: string) => void;
  onError: (message: string) => void;
  onDone: (grounded?: boolean) => void;
}

export interface StreamChatOptions {
  documentIds?: string[] | null;
  mode?: AnswerMode;
  detailLevel?: DetailLevel;
}

export async function streamChat(
  message: string,
  history: ChatHistoryMessage[],
  callbacks: StreamChatCallbacks,
  options: StreamChatOptions = {}
): Promise<void> {
  const payload: Record<string, unknown> = { message, history };
  if (options.documentIds && options.documentIds.length > 0) {
    payload.document_ids = options.documentIds;
  }
  if (options.mode) {
    payload.mode = options.mode;
  }
  if (options.detailLevel) {
    payload.detail_level = options.detailLevel;
  }

  const response = await fetch(`${API_BASE}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "text/event-stream",
    },
    body: JSON.stringify(payload),
    signal: callbacks.signal,
  });

  if (!response.ok) {
    throw await parseErrorResponse(response);
  }

  if (!response.body) {
    throw new ApiError(500, "EMPTY_STREAM", "Server did not return a stream.");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  const processBlock = (block: string): boolean => {
    const trimmed = block.trim();
    if (!trimmed) return false;

    let eventName = "message";
    const dataLines: string[] = [];

    for (const line of trimmed.split(/\r?\n/)) {
      if (line.startsWith("event:")) {
        eventName = line.slice(6).trim();
      } else if (line.startsWith("data:")) {
        dataLines.push(line.slice(5).trim());
      }
    }

    if (dataLines.length === 0) return false;
    const rawData = dataLines.join("\n");
    const payload = JSON.parse(rawData) as Record<string, unknown>;

    if (eventName === "sources") {
      callbacks.onSources((payload.sources as SourcePassage[]) ?? []);
    } else if (eventName === "token") {
      const token = typeof payload.token === "string" ? payload.token : "";
      if (token) callbacks.onToken(token);
    } else if (eventName === "error") {
      const msg =
        typeof payload.message === "string"
          ? payload.message
          : "An error occurred while generating the answer.";
      callbacks.onError(msg);
    } else if (eventName === "done") {
      const grounded = typeof payload.grounded === "boolean" ? payload.grounded : undefined;
      callbacks.onDone(grounded);
      return true;
    }
    return false;
  };

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;

    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split(/\r?\n\r?\n/);
    buffer = parts.pop() ?? "";

    for (const part of parts) {
      if (processBlock(part)) {
        return;
      }
    }
  }

  if (buffer.trim()) {
    processBlock(buffer);
  }
  callbacks.onDone();
}
