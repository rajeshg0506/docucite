import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { ArrowUp, Square } from "lucide-react";

interface ComposerProps {
  hasDocuments: boolean;
  isStreaming: boolean;
  isOffline: boolean;
  onSend: (text: string) => void;
  onStop: () => void;
}

export function Composer({ hasDocuments, isStreaming, isOffline, onSend, onStop }: ComposerProps) {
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
      <div className="mx-auto max-w-3xl">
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
                  ? "Ask a question about your documents... (Enter to send, Shift+Enter for new line)"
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
        <p className="mt-1.5 text-center text-[11px] text-[var(--text-muted)]">
          Answers prioritize your uploaded documents with citations and fall back to general
          knowledge when needed.
        </p>
      </div>
    </div>
  );
}
