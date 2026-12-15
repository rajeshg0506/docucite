import { Children, cloneElement, isValidElement, memo, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { Check, Copy, Pencil, RotateCcw, ThumbsDown, ThumbsUp, X } from "lucide-react";
import type { ChatMessage, FeedbackVote, SourcePassage } from "../types";
import { CitationChip } from "./CitationChip";

interface MessageBubbleProps {
  message: ChatMessage;
  activeSource: SourcePassage | null;
  onSelectSource: (source: SourcePassage, allSources: SourcePassage[]) => void;
  isLatestAssistant?: boolean;
  isStreamingThread?: boolean;
  onRegenerate?: () => void;
  onEditMessage?: (messageId: string, newText: string) => void;
  onFeedback?: (messageId: string, vote: FeedbackVote | undefined) => void;
}

const CITATION_GROUP_RE = /\[(\d+(?:\s*,\s*\d+)*)\]/g;

function injectCitations(
  node: ReactNode,
  sources: SourcePassage[],
  activeSource: SourcePassage | null,
  onSelectSource: (source: SourcePassage, allSources: SourcePassage[]) => void
): ReactNode {
  return Children.map(node, (child, idx) => {
    if (typeof child === "string") {
      const parts: ReactNode[] = [];
      let lastIndex = 0;
      let match: RegExpExecArray | null;
      CITATION_GROUP_RE.lastIndex = 0;

      while ((match = CITATION_GROUP_RE.exec(child)) !== null) {
        if (match.index > lastIndex) {
          parts.push(child.slice(lastIndex, match.index));
        }
        const indices = match[1]
          .split(",")
          .map((s) => Number.parseInt(s.trim(), 10))
          .filter((n) => Number.isFinite(n));

        indices.forEach((citIdx, subIdx) => {
          const matchedSource = sources.find((s) => s.index === citIdx);
          const isActive =
            Boolean(activeSource && matchedSource) &&
            activeSource?.index === matchedSource?.index &&
            activeSource?.document_id === matchedSource?.document_id &&
            activeSource?.chunk_index === matchedSource?.chunk_index;

          parts.push(
            <CitationChip
              key={`cit-${idx}-${match?.index}-${subIdx}`}
              index={citIdx}
              source={matchedSource}
              isActive={isActive}
              onSelect={(src) => onSelectSource(src, sources)}
            />
          );
        });

        lastIndex = match.index + match[0].length;
      }

      if (lastIndex === 0) return child;
      if (lastIndex < child.length) {
        parts.push(child.slice(lastIndex));
      }
      return parts;
    }

    if (isValidElement<{ children?: ReactNode }>(child)) {
      if (child.type === "code" || child.type === "pre") {
        return child;
      }
      if (child.props.children !== undefined) {
        return cloneElement(
          child,
          undefined,
          injectCitations(child.props.children, sources, activeSource, onSelectSource)
        );
      }
    }

    return child;
  });
}

function CodeBlock({ className, children }: { className?: string; children?: ReactNode }) {
  const [copied, setCopied] = useState(false);
  const rawCode = String(children ?? "").replace(/\n$/, "");
  const langMatch = /language-(\w+)/.exec(className ?? "");
  const language = langMatch?.[1] ?? "text";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(rawCode);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard API unavailable in restricted contexts
    }
  };

  return (
    <div className="my-3 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] font-sans">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-muted)]">
        <span className="font-mono uppercase tracking-wide">{language}</span>
        <button
          type="button"
          onClick={handleCopy}
          aria-label="Copy code block"
          className="inline-flex items-center gap-1 rounded px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
        >
          {copied ? (
            <>
              <Check className="h-3.5 w-3.5 text-[var(--accent)]" aria-hidden="true" />
              <span>Copied</span>
            </>
          ) : (
            <>
              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Copy</span>
            </>
          )}
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-xs leading-relaxed text-[var(--text-primary)]">
        <code className="font-mono">{rawCode}</code>
      </pre>
    </div>
  );
}

export const MessageBubble = memo(function MessageBubble({
  message,
  activeSource,
  onSelectSource,
  isLatestAssistant = false,
  isStreamingThread = false,
  onRegenerate,
  onEditMessage,
  onFeedback,
}: MessageBubbleProps) {
  const [copiedAnswer, setCopiedAnswer] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [draftText, setDraftText] = useState(message.content);

  if (message.role === "user") {
    const submitEdit = () => {
      const trimmed = draftText.trim();
      if (trimmed && onEditMessage) {
        onEditMessage(message.id, trimmed);
      }
      setIsEditing(false);
    };

    return (
      <div className="group flex justify-end">
        <div className="flex max-w-[85%] flex-col items-end gap-1 md:max-w-[75%]">
          {isEditing ? (
            <div className="w-full min-w-[260px] rounded-2xl border border-[var(--accent)] bg-[var(--bg-surface)] p-3 shadow-sm">
              <textarea
                rows={3}
                value={draftText}
                onChange={(e) => setDraftText(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" && !e.shiftKey) {
                    e.preventDefault();
                    submitEdit();
                  }
                  if (e.key === "Escape") {
                    setIsEditing(false);
                    setDraftText(message.content);
                  }
                }}
                aria-label="Edit your message"
                autoFocus
                className="w-full resize-none bg-transparent text-sm text-[var(--text-primary)] focus:outline-none"
              />
              <div className="mt-2 flex justify-end gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setDraftText(message.content);
                  }}
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border-subtle)] px-2.5 py-1 text-xs text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
                >
                  <X className="h-3 w-3" aria-hidden="true" />
                  <span>Cancel</span>
                </button>
                <button
                  type="button"
                  onClick={submitEdit}
                  disabled={!draftText.trim()}
                  className="inline-flex items-center gap-1 rounded-md bg-[var(--accent)] px-2.5 py-1 text-xs font-medium text-[var(--accent-ink)] hover:bg-[var(--accent-hover)] disabled:opacity-40"
                >
                  <Check className="h-3 w-3" aria-hidden="true" />
                  <span>Resend</span>
                </button>
              </div>
            </div>
          ) : (
            <>
              <div className="rounded-2xl rounded-br-sm border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm leading-relaxed text-[var(--text-primary)]">
                <p className="whitespace-pre-wrap">{message.content}</p>
              </div>
              {onEditMessage && !isStreamingThread && (
                <button
                  type="button"
                  onClick={() => {
                    setDraftText(message.content);
                    setIsEditing(true);
                  }}
                  aria-label="Edit and resend message"
                  className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] opacity-0 transition-opacity hover:text-[var(--text-primary)] group-hover:opacity-100 focus-visible:opacity-100"
                >
                  <Pencil className="h-3 w-3" aria-hidden="true" />
                  <span>Edit</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>
    );
  }

  const wrapWithCitations = (children: ReactNode) =>
    injectCitations(children, message.sources, activeSource, onSelectSource);

  const handleCopyAnswer = async () => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedAnswer(true);
      setTimeout(() => setCopiedAnswer(false), 1800);
    } catch {
      // Clipboard API unavailable
    }
  };

  return (
    <article className="space-y-2.5" aria-label="Assistant response">
      <div className="flex items-center gap-2 text-xs font-medium text-[var(--text-muted)]">
        <span className="uppercase tracking-wider">Answer</span>
        {message.isStreaming && (
          <span className="inline-flex items-center gap-1.5 text-[var(--accent)]">
            <span
              className="h-1.5 w-1.5 rounded-full bg-[var(--accent)] animate-pulse"
              aria-hidden="true"
            />
            Generating
          </span>
        )}
      </div>

      <div className="prose-answer text-[15px]" aria-live={message.isStreaming ? "polite" : "off"}>
        {message.content ? (
          <ReactMarkdown
            remarkPlugins={[remarkGfm]}
            rehypePlugins={[rehypeSanitize]}
            components={{
              p: ({ children }) => <p>{wrapWithCitations(children)}</p>,
              li: ({ children }) => <li>{wrapWithCitations(children)}</li>,
              blockquote: ({ children }) => <blockquote>{wrapWithCitations(children)}</blockquote>,
              table: ({ children }) => (
                <div className="overflow-x-auto">
                  <table>{children}</table>
                </div>
              ),
              td: ({ children }) => <td>{wrapWithCitations(children)}</td>,
              th: ({ children }) => <th>{wrapWithCitations(children)}</th>,
              h1: ({ children }) => <h1>{wrapWithCitations(children)}</h1>,
              h2: ({ children }) => <h2>{wrapWithCitations(children)}</h2>,
              h3: ({ children }) => <h3>{wrapWithCitations(children)}</h3>,
              code: ({ className, children }) => {
                const text = String(children ?? "");
                const isBlock = Boolean(className) || text.includes("\n");
                if (isBlock) {
                  return <CodeBlock className={className}>{children}</CodeBlock>;
                }
                return (
                  <code className="rounded bg-[var(--bg-elevated)] px-1.5 py-0.5 font-mono text-[0.85em] text-[var(--text-primary)]">
                    {children}
                  </code>
                );
              },
              pre: ({ children }) => <>{children}</>,
            }}
          >
            {message.content}
          </ReactMarkdown>
        ) : message.isStreaming ? (
          <div className="space-y-2 py-1" aria-label="Loading answer">
            <div className="h-3.5 w-3/4 rounded bg-[var(--bg-elevated)] animate-pulse" />
            <div className="h-3.5 w-1/2 rounded bg-[var(--bg-elevated)] animate-pulse" />
          </div>
        ) : null}
      </div>

      {message.error && (
        <p
          role="alert"
          className="rounded-md border border-[var(--danger)]/30 bg-[var(--danger-soft)] px-3 py-2 text-xs text-[var(--danger)]"
        >
          {message.error}
        </p>
      )}

      {message.sources.length > 0 && !message.isStreaming && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-xs text-[var(--text-muted)] mr-1">Sources:</span>
          {message.sources.map((src) => {
            const isActive =
              activeSource?.index === src.index &&
              activeSource?.document_id === src.document_id &&
              activeSource?.chunk_index === src.chunk_index;
            return (
              <button
                key={`${src.document_id}-${src.chunk_index}-${src.index}`}
                type="button"
                onClick={() => onSelectSource(src, message.sources)}
                className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-xs transition-colors ${
                  isActive
                    ? "border-[var(--accent)] bg-[var(--accent)] text-[var(--accent-ink)]"
                    : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                }`}
              >
                <span className="font-semibold">[{src.index}]</span>
                <span className="max-w-[160px] truncate">{src.filename}</span>
                {src.page !== null && <span className="opacity-75">p.{src.page}</span>}
              </button>
            );
          })}
        </div>
      )}

      {!message.isStreaming && message.content && (
        <div className="flex flex-wrap items-center gap-1 pt-0.5">
          <button
            type="button"
            onClick={() => void handleCopyAnswer()}
            aria-label="Copy answer"
            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
          >
            {copiedAnswer ? (
              <>
                <Check className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                <span>Copied</span>
              </>
            ) : (
              <>
                <Copy className="h-3 w-3" aria-hidden="true" />
                <span>Copy</span>
              </>
            )}
          </button>

          {isLatestAssistant && onRegenerate && !isStreamingThread && (
            <button
              type="button"
              onClick={onRegenerate}
              aria-label="Regenerate answer"
              className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-[11px] font-medium text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              <span>Regenerate</span>
            </button>
          )}

          {onFeedback && (
            <div
              className="ml-1 flex items-center gap-0.5"
              role="group"
              aria-label="Answer feedback"
            >
              <button
                type="button"
                onClick={() => onFeedback(message.id, message.feedback === "up" ? undefined : "up")}
                aria-label="Mark answer helpful"
                aria-pressed={message.feedback === "up"}
                className={`rounded-md p-1 transition-colors ${
                  message.feedback === "up"
                    ? "bg-[var(--accent-soft)] text-[var(--accent)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                }`}
              >
                <ThumbsUp className="h-3 w-3" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() =>
                  onFeedback(message.id, message.feedback === "down" ? undefined : "down")
                }
                aria-label="Mark answer not helpful"
                aria-pressed={message.feedback === "down"}
                className={`rounded-md p-1 transition-colors ${
                  message.feedback === "down"
                    ? "bg-[var(--danger-soft)] text-[var(--danger)]"
                    : "text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                }`}
              >
                <ThumbsDown className="h-3 w-3" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>
      )}
    </article>
  );
});
