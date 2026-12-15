import { memo } from "react";
import { Eye, FileText, Trash2 } from "lucide-react";
import type { DocumentMetadata } from "../types";

interface DocumentListProps {
  documents: DocumentMetadata[];
  isLoading: boolean;
  deletingId: string | null;
  selectedIds?: string[];
  onToggleSelect?: (id: string) => void;
  onPreview?: (id: string) => void;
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
  selectedIds = [],
  onToggleSelect,
  onPreview,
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
        const isScoped = selectedIds.includes(doc.id);
        return (
          <li
            key={doc.id}
            className={`group flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 transition-colors ${
              isScoped
                ? "border-[var(--accent)] bg-[var(--accent-soft)]/50"
                : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
            }`}
          >
            <div className="flex min-w-0 items-start gap-2">
              {onToggleSelect ? (
                <input
                  type="checkbox"
                  checked={isScoped}
                  onChange={() => onToggleSelect(doc.id)}
                  aria-label={`Scope search to ${doc.filename}`}
                  className="mt-1 h-3.5 w-3.5 shrink-0 rounded border-[var(--border-strong)] accent-[var(--accent)] cursor-pointer"
                />
              ) : (
                <FileText
                  className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                  aria-hidden="true"
                />
              )}

              <div className="min-w-0">
                <button
                  type="button"
                  onClick={() => onPreview?.(doc.id)}
                  disabled={!onPreview}
                  className="block max-w-full truncate text-left text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent)] disabled:cursor-default disabled:hover:text-[var(--text-primary)]"
                  title={doc.filename}
                >
                  {doc.filename}
                </button>
                <p className="text-[11px] text-[var(--text-muted)]">
                  {formatBytes(doc.size_bytes)}
                  {doc.page_count !== null ? ` · ${doc.page_count}p` : ""}
                  {` · ${doc.chunk_count} chunks`}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-0.5">
              {onPreview && (
                <button
                  type="button"
                  onClick={() => onPreview(doc.id)}
                  aria-label={`Preview ${doc.filename}`}
                  className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                >
                  <Eye className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}

              <button
                type="button"
                onClick={() => onDelete(doc.id)}
                disabled={isDeleting}
                aria-label={`Delete ${doc.filename}`}
                className="rounded-md p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--danger-soft)] hover:text-[var(--danger)] disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </li>
        );
      })}
    </ul>
  );
});
