import { useRef, useState, type ChangeEvent, type DragEvent } from "react";
import { AlertCircle, CheckCircle2, Loader2, Upload, X } from "lucide-react";
import type { UploadQueueItem } from "../types";

interface UploadButtonProps {
  onFilesSelected: (files: File[]) => void;
  uploadQueue: UploadQueueItem[];
  onDismissItem: (id: string) => void;
  compact?: boolean;
}

export function UploadButton({
  onFilesSelected,
  uploadQueue,
  onDismissItem,
  compact = false,
}: UploadButtonProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleInputChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    if (files.length > 0) {
      onFilesSelected(files);
    }
    event.target.value = "";
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    event.stopPropagation();
    setIsDragging(false);
    const files = Array.from(event.dataTransfer.files ?? []);
    if (files.length > 0) {
      onFilesSelected(files);
    }
  };

  return (
    <div className="space-y-2.5">
      <input
        ref={inputRef}
        type="file"
        multiple
        accept=".pdf,.txt,.md,.docx"
        onChange={handleInputChange}
        className="sr-only"
        aria-label="Upload documents"
        data-testid="file-upload-input"
      />

      {compact ? (
        <button
          type="button"
          onClick={() => inputRef.current?.click()}
          className="inline-flex items-center gap-2 rounded-lg bg-[var(--accent)] px-4 py-2 text-sm font-medium text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
        >
          <Upload className="h-4 w-4" aria-hidden="true" />
          <span>Add documents</span>
        </button>
      ) : (
        <div
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed p-3 text-center transition-colors ${
            isDragging
              ? "border-[var(--accent)] bg-[var(--accent-soft)]"
              : "border-[var(--border-strong)] bg-[var(--bg-surface)]"
          }`}
        >
          <button
            type="button"
            onClick={() => inputRef.current?.click()}
            className="flex w-full items-center justify-center gap-2 rounded-lg bg-[var(--accent)] px-3 py-2 text-xs font-semibold text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)]"
          >
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Add documents</span>
          </button>
          <p className="mt-2 text-[11px] text-[var(--text-muted)]">
            Drop .pdf, .txt, .md, .docx here (max 20 MB)
          </p>
        </div>
      )}

      {uploadQueue.length > 0 && (
        <ul className="space-y-1.5" aria-label="Upload progress">
          {uploadQueue.map((item) => (
            <li
              key={item.id}
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-2 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-1.5">
                  {item.status === "uploading" || item.status === "indexing" ? (
                    <Loader2
                      className="h-3.5 w-3.5 shrink-0 animate-spin text-[var(--accent)]"
                      aria-hidden="true"
                    />
                  ) : item.status === "failed" ? (
                    <AlertCircle
                      className="h-3.5 w-3.5 shrink-0 text-[var(--danger)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2
                      className="h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="truncate font-medium text-[var(--text-primary)]">
                    {item.filename}
                  </span>
                </div>

                <div className="flex shrink-0 items-center gap-1">
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-semibold uppercase ${
                      item.status === "failed"
                        ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                        : item.status === "duplicate"
                          ? "bg-[var(--warning-soft)] text-[var(--warning)]"
                          : "bg-[var(--accent-soft)] text-[var(--accent)]"
                    }`}
                  >
                    {item.status === "uploading" ? `${item.progress}%` : item.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => onDismissItem(item.id)}
                    aria-label={`Dismiss upload status for ${item.filename}`}
                    className="rounded p-0.5 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </div>
              </div>

              {(item.status === "uploading" || item.status === "indexing") && (
                <div className="mt-1.5 h-1 w-full overflow-hidden rounded-full bg-[var(--bg-subtle)]">
                  <div
                    className="h-full bg-[var(--accent)] transition-all"
                    style={{ width: `${item.status === "indexing" ? 100 : item.progress}%` }}
                  />
                </div>
              )}

              {item.reason && (
                <p
                  className={`mt-1 text-[11px] leading-snug ${
                    item.status === "failed"
                      ? "text-[var(--danger)]"
                      : "text-[var(--text-secondary)]"
                  }`}
                >
                  {item.reason}
                </p>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
