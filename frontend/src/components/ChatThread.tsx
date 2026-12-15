import { useEffect, useRef, useState } from "react";
import { ArrowDown } from "lucide-react";
import type { ChatMessage, FeedbackVote, SourcePassage } from "../types";
import { MessageBubble } from "./MessageBubble";

interface ChatThreadProps {
  messages: ChatMessage[];
  activeSource: SourcePassage | null;
  isStreaming: boolean;
  onSelectSource: (source: SourcePassage, allSources: SourcePassage[]) => void;
  onRegenerate: () => void;
  onEditMessage: (messageId: string, newText: string) => void;
  onFeedback: (messageId: string, vote: FeedbackVote | undefined) => void;
}

export function ChatThread({
  messages,
  activeSource,
  isStreaming,
  onSelectSource,
  onRegenerate,
  onEditMessage,
  onFeedback,
}: ChatThreadProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const shouldFollowRef = useRef(true);
  const [showJumpButton, setShowJumpButton] = useState(false);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isNearBottom = distanceFromBottom < 72;
    shouldFollowRef.current = isNearBottom;
    setShowJumpButton(!isNearBottom);
  };

  useEffect(() => {
    if (shouldFollowRef.current) {
      endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
    }
  }, [messages]);

  const jumpToBottom = () => {
    shouldFollowRef.current = true;
    setShowJumpButton(false);
    endRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  };

  let lastAssistantId = "";
  for (let i = messages.length - 1; i >= 0; i -= 1) {
    if (messages[i].role === "assistant") {
      lastAssistantId = messages[i].id;
      break;
    }
  }

  return (
    <div className="relative flex-1 overflow-hidden">
      <div
        ref={scrollRef}
        onScroll={handleScroll}
        className="h-full overflow-y-auto px-4 py-6 md:px-8"
        role="log"
        aria-label="Conversation messages"
      >
        <div className="mx-auto max-w-3xl space-y-6">
          {messages.map((message) => (
            <MessageBubble
              key={message.id}
              message={message}
              activeSource={activeSource}
              onSelectSource={onSelectSource}
              isLatestAssistant={message.id === lastAssistantId}
              isStreamingThread={isStreaming}
              onRegenerate={onRegenerate}
              onEditMessage={onEditMessage}
              onFeedback={onFeedback}
            />
          ))}
          <div ref={endRef} />
        </div>
      </div>

      {showJumpButton && (
        <button
          type="button"
          onClick={jumpToBottom}
          aria-label="Scroll to latest message"
          className="absolute bottom-4 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 rounded-full border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-1.5 text-xs font-medium text-[var(--text-primary)] shadow-md hover:bg-[var(--bg-elevated)]"
        >
          <ArrowDown className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Jump to latest</span>
        </button>
      )}
    </div>
  );
}
