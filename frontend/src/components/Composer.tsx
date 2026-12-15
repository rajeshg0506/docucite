import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, Filter, Square, X } from "lucide-react";
import type { AnswerMode, DetailLevel, DocumentMetadata } from "../types";

interface ComposerProps {
  hasDocuments: boolean;
  isStreaming: boolean;
  isOffline: boolean;
  answerMode: AnswerMode;
  detailLevel: DetailLevel;
  scopedDocuments: DocumentMetadata[];
  onChangeAnswerMode: (mode: AnswerMode) => void;
  onChangeDetailLevel: (detail: DetailLevel) => void;
  onClearScope: () => void;
  onSend: (text: string) => void;
  onStop: () => void;
}

export function Composer({
  hasDocuments,
  isStreaming,
  isOffline,
  answerMode,
  detailLevel,
  scopedDocuments,
  onChangeAnswerMode,
  onChangeDetailLevel,
  onClearScope,
  onSend,
  onStop,
}: ComposerProps) {
  const [value, setValue] = useState("");
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);

  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 180)}px`;
  }, [value]);

  const disabled = !hasDocuments || isOffline;
  const canSend = !disabled && !isStreaming && value.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    onSend(value);
    setValue("");
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      submit();
    }
  };

  return (
    <div className="border-t border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-4 py-3 md:px-8 md:py-4">
      <div className="mx-auto max-w-3xl space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-1.5">
            <div
              className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
              role="group"
              aria-label="Answer grounding mode"
            >
              <button
                type="button"
                onClick={() => onChangeAnswerMode("hybrid")}
                aria-pressed={answerMode === "hybrid"}
                className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                  answerMode === "hybrid"
                    ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Docs + General
              </button>
              <button
                type="button"
                onClick={() => onChangeAnswerMode("strict")}
                aria-pressed={answerMode === "strict"}
                className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                  answerMode === "strict"
                    ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                Docs only
              </button>
            </div>

            <div
              className="inline-flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
              role="group"
              aria-label="Response detail level"
            >
              <button
                type="button"
                onClick={() => onChangeDetailLevel("detailed")}
                aria-pressed={detailLevel === "detailed"}
                className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                  detailLevel === "detailed"
                    ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                Detailed
              </button>
              <button
                type="button"
                onClick={() => onChangeDetailLevel("concise")}
                aria-pressed={detailLevel === "concise"}
                className={`rounded-md px-2 py-0.5 font-medium transition-colors ${
                  detailLevel === "concise"
                    ? "bg-[var(--bg-elevated)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                Concise
              </button>
            </div>
          </div>

          {scopedDocuments.length > 0 && (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-[var(--accent)]/40 bg-[var(--accent-soft)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--accent)]">
              <Filter className="h-3 w-3" aria-hidden="true" />
              <span className="max-w-[180px] truncate">
                {scopedDocuments.length === 1
                  ? scopedDocuments[0].filename
                  : `${scopedDocuments.length} docs scoped`}
              </span>
              <button
                type="button"
                onClick={onClearScope}
                aria-label="Clear document scope"
                className="rounded-full p-0.5 hover:bg-[var(--accent)] hover:text-[var(--accent-ink)]"
              >
                <X className="h-2.5 w-2.5" aria-hidden="true" />
              </button>
            </span>
          )}
        </div>

        <div
          className={`flex items-end gap-2 rounded-xl border bg-[var(--bg-surface)] px-3 py-2 shadow-sm transition-colors ${
            disabled
              ? "border-[var(--border-subtle)] opacity-75"
              : "border-[var(--border-strong)] focus-within:border-[var(--accent)]"
          }`}
        >
          <label htmlFor="chat-composer-input" className="sr-only">
            Ask a question about your documents
          </label>
          <textarea
            id="chat-composer-input"
            ref={textareaRef}
            rows={1}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={disabled}
            placeholder={
              isOffline
                ? "Server is unavailable. Retry connection above..."
                : hasDocuments
                  ? "Ask a question about your documents... (Press / to focus)"
                  : "Upload at least one document to start asking questions..."
            }
            className="max-h-[180px] min-h-[24px] flex-1 resize-none bg-transparent py-1 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none disabled:cursor-not-allowed"
          />

          {isStreaming ? (
            <button
              type="button"
              onClick={onStop}
              aria-label="Stop generating"
              className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-[var(--danger)] px-3 text-xs font-medium text-white hover:opacity-90"
            >
              <Square className="h-3 w-3 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={submit}
              disabled={!canSend}
              aria-label="Send message"
              className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-[var(--accent)] text-[var(--accent-ink)] transition-colors hover:bg-[var(--accent-hover)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <ArrowUp className="h-4 w-4" aria-hidden="true" />
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
