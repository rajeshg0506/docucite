import { memo } from "react";
import { FileText, Trash2 } from "lucide-react";
import type { DocumentMetadata } from "../types";

interface DocumentListProps {
  documents: DocumentMetadata[];
  isLoading: boolean;
  deletingId: string | null;
  onDelete: (id: string) => void;
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const DocumentList = memo(function DocumentList({
  documents,
  isLoading,
  deletingId,
  onDelete,
}: DocumentListProps) {
  if (isLoading) {
    return (
      <div className="space-y-2" aria-label="Loading documents">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-12 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 animate-pulse"
          >
            <div className="h-3 w-3/4 rounded bg-[var(--bg-subtle)]" />
            <div className="mt-2 h-2.5 w-1/2 rounded bg-[var(--bg-subtle)]" />
          </div>
        ))}
      </div>
    );
  }

  if (documents.length === 0) {
    return (
      <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-4 text-center text-xs text-[var(--text-muted)]">
        No documents indexed yet.
      </p>
    );
  }

  return (
    <ul className="space-y-1.5" aria-label="Uploaded documents">
      {documents.map((doc) => {
        const isDeleting = deletingId === doc.id;
        return (
          <li
            key={doc.id}
            className="group flex items-center justify-between gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 transition-colors hover:border-[var(--border-strong)]"
          >
            <div className="flex min-w-0 items-start gap-2">
              <FileText
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p
                  className="truncate text-xs font-medium text-[var(--text-primary)]"
                  title={doc.filename}
                >
                  {doc.filename}
                </p>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {formatBytes(doc.size_bytes)}
                  {doc.page_count !== null ? ` · ${doc.page_count}p` : ""}
                  {` · ${doc.chunk_count} chunks`}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={() => onDelete(doc.id)}
              disabled={isDeleting}
              aria-label={`Delete ${doc.filename}`}
              className="shrink-0 rounded-md p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] disabled:opacity-40"
            >
              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </li>
        );
      })}
    </ul>
  );
});
