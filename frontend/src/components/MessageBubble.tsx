import { Children, cloneElement, isValidElement, memo, useState, type ReactNode } from "react";
import ReactMarkdown from "react-markdown";
import rehypeSanitize from "rehype-sanitize";
import remarkGfm from "remark-gfm";
import { Check, Copy } from "lucide-react";
import type { ChatMessage, SourcePassage } from "../types";
import { CitationChip } from "./CitationChip";

interface MessageBubbleProps {
  message: ChatMessage;
  activeSource: SourcePassage | null;
  onSelectSource: (source: SourcePassage, allSources: SourcePassage[]) => void;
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
}: MessageBubbleProps) {
  if (message.role === "user") {
    return (
      <div className="flex justify-end">
        <div className="max-w-[85%] rounded-2xl rounded-br-sm border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-2.5 text-sm leading-relaxed text-[var(--text-primary)] md:max-w-[75%]">
          <p className="whitespace-pre-wrap">{message.content}</p>
        </div>
      </div>
    );
  }

  const wrapWithCitations = (children: ReactNode) =>
    injectCitations(children, message.sources, activeSource, onSelectSource);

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
    </article>
  );
});
