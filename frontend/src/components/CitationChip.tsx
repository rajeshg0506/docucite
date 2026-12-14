import type { SourcePassage } from "../types";

interface CitationChipProps {
  index: number;
  source?: SourcePassage;
  isActive?: boolean;
  onSelect: (source: SourcePassage) => void;
}

export function CitationChip({ index, source, isActive = false, onSelect }: CitationChipProps) {
  if (!source) {
    return (
      <span
        className="mx-0.5 inline-flex items-center rounded px-1.5 py-0.5 font-sans text-xs font-medium bg-[var(--bg-subtle)] text-[var(--text-muted)]"
        title={`Reference [${index}]`}
      >
        [{index}]
      </span>
    );
  }

  const pageLabel = source.page !== null ? `, page ${source.page}` : "";
  return (
    <button
      type="button"
      onClick={() => onSelect(source)}
      aria-label={`View source ${index}: ${source.filename}${pageLabel}`}
      aria-pressed={isActive}
      className={`mx-0.5 inline-flex items-center rounded px-1.5 py-0.5 font-sans text-xs font-semibold transition-colors align-baseline ${
        isActive
          ? "bg-[var(--accent)] text-[var(--accent-ink)]"
          : "bg-[var(--accent-soft)] text-[var(--accent)] hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
      }`}
    >
      [{index}]
    </button>
  );
}
