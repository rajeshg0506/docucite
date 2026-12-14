import { useEffect } from "react";
import { BookOpen, FileText, X } from "lucide-react";
import type { SourcePassage } from "../types";

interface SourcePanelProps {
  source: SourcePassage | null;
  sources: SourcePassage[];
  onSelectSource: (source: SourcePassage) => void;
  onClose: () => void;
}

export function SourcePanel({ source, sources, onSelectSource, onClose }: SourcePanelProps) {
  useEffect(() => {
    if (!source) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [source, onClose]);

  if (!source) return null;

  const matchPercent = Math.round(source.score * 100);

  return (
    <>
      {/* Mobile backdrop */}
      <div
        className="fixed inset-0 z-30 bg-black/40 md:hidden"
        onClick={onClose}
        aria-hidden="true"
      />

      <aside
        aria-label="Source passage details"
        role="region"
        className="fixed inset-x-0 bottom-0 z-40 flex max-h-[78vh] flex-col rounded-t-2xl border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xl md:static md:inset-auto md:z-auto md:h-full md:max-h-none md:w-[380px] md:shrink-0 md:rounded-none md:border-l md:border-t-0 md:shadow-none"
      >
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
          <div className="flex items-center gap-2">
            <BookOpen className="h-4 w-4 text-[var(--accent)]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[var(--text-primary)]">Source Passage</h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close source panel"
            className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        {sources.length > 1 && (
          <div
            className="flex flex-wrap gap-1.5 border-b border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2"
            role="tablist"
            aria-label="Cited passages"
          >
            {sources.map((item) => {
              const selected =
                item.index === source.index &&
                item.document_id === source.document_id &&
                item.chunk_index === source.chunk_index;
              return (
                <button
                  key={`${item.document_id}-${item.chunk_index}-${item.index}`}
                  type="button"
                  role="tab"
                  aria-selected={selected}
                  onClick={() => onSelectSource(item)}
                  className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                    selected
                      ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                      : "bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  [{item.index}]
                </button>
              );
            })}
          </div>
        )}

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 space-y-2">
            <div className="flex items-start gap-2">
              <FileText
                className="mt-0.5 h-4 w-4 shrink-0 text-[var(--accent)]"
                aria-hidden="true"
              />
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium text-[var(--text-primary)]">
                  {source.filename}
                </p>
                <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--text-secondary)]">
                  <span>{source.page !== null ? `Page ${source.page}` : "Document text"}</span>
                  <span aria-hidden="true">·</span>
                  <span>Chunk #{source.chunk_index + 1}</span>
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between pt-1 border-t border-[var(--border-subtle)]">
              <span className="text-xs text-[var(--text-muted)]">Match score</span>
              <span className="rounded-full bg-[var(--accent-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--accent)]">
                {matchPercent}% match
              </span>
            </div>
          </div>

          <div>
            <p className="mb-2 text-xs font-medium uppercase tracking-wide text-[var(--text-muted)]">
              Cited Excerpt [{source.index}]
            </p>
            <div className="rounded-lg border border-[var(--border-subtle)] border-l-4 border-l-[var(--accent)] bg-[var(--highlight-bg)] p-3.5">
              <p className="whitespace-pre-wrap font-serif text-sm leading-relaxed text-[var(--highlight-ink)]">
                <mark className="bg-transparent text-inherit">{source.text}</mark>
              </p>
            </div>
          </div>
        </div>
      </aside>
    </>
  );
}
