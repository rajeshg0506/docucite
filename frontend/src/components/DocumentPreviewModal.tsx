import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText, Loader2, X } from "lucide-react";
import { previewDocument } from "../api/client";

interface DocumentPreviewModalProps {
  documentId: string | null;
  onClose: () => void;
}

export function DocumentPreviewModal({ documentId, onClose }: DocumentPreviewModalProps) {
  useEffect(() => {
    if (!documentId) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handleKey);
    return () => window.removeEventListener("keydown", handleKey);
  }, [documentId, onClose]);

  const previewQuery = useQuery({
    queryKey: ["document-preview", documentId],
    queryFn: () => previewDocument(documentId!, 60),
    enabled: Boolean(documentId),
    retry: 1,
  });

  if (!documentId) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Document preview"
      onClick={onClose}
    >
      <div
        className="flex max-h-[85vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex min-w-0 items-center gap-2.5">
            <FileText className="h-4 w-4 shrink-0 text-[var(--accent)]" aria-hidden="true" />
            <div className="min-w-0">
              <h2 className="truncate text-sm font-semibold text-[var(--text-primary)]">
                {previewQuery.data?.document.filename ?? "Document preview"}
              </h2>
              {previewQuery.data && (
                <p className="text-[11px] text-[var(--text-muted)]">
                  Showing {previewQuery.data.chunks.length} of {previewQuery.data.total_chunks}{" "}
                  indexed chunks
                  {previewQuery.data.document.page_count !== null
                    ? ` · ${previewQuery.data.document.page_count} pages`
                    : ""}
                </p>
              )}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close document preview"
            className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {previewQuery.isLoading ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-[var(--text-muted)]">
              <Loader2 className="h-4 w-4 animate-spin text-[var(--accent)]" aria-hidden="true" />
              <span>Loading extracted passages...</span>
            </div>
          ) : previewQuery.isError ? (
            <p
              role="alert"
              className="rounded-lg border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3 py-2.5 text-xs text-[var(--danger)]"
            >
              {previewQuery.error instanceof Error
                ? previewQuery.error.message
                : "Could not load document preview."}
            </p>
          ) : previewQuery.data && previewQuery.data.chunks.length > 0 ? (
            previewQuery.data.chunks.map((chunk) => (
              <section
                key={chunk.chunk_index}
                className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3.5 space-y-1.5"
              >
                <div className="flex items-center justify-between text-[11px] font-medium text-[var(--text-muted)]">
                  <span>Chunk #{chunk.chunk_index + 1}</span>
                  <span>{chunk.page !== null ? `Page ${chunk.page}` : "Text block"}</span>
                </div>
                <p className="whitespace-pre-wrap font-serif text-sm leading-relaxed text-[var(--text-primary)]">
                  {chunk.text}
                </p>
              </section>
            ))
          ) : (
            <p className="py-8 text-center text-xs text-[var(--text-muted)]">
              No extracted chunks available.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
