import { useCallback, useRef, useState } from "react";
import { ApiError, streamChat } from "../api/client";
import type { ChatHistoryMessage, ChatMessage, SourcePassage } from "../types";

function makeId(): string {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function useChatStream() {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [isStreaming, setIsStreaming] = useState(false);
  const [streamError, setStreamError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const messagesRef = useRef<ChatMessage[]>(messages);
  messagesRef.current = messages;

  const stop = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setMessages((prev) =>
      prev.map((msg) => (msg.isStreaming ? { ...msg, isStreaming: false } : msg))
    );
  }, []);

  const resetChat = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setStreamError(null);
    setMessages([]);
  }, []);

  const clearError = useCallback(() => {
    setStreamError(null);
  }, []);

  const sendMessage = useCallback(async (rawText: string) => {
    const query = rawText.trim();
    if (!query || abortRef.current) return;

    setStreamError(null);

    const history: ChatHistoryMessage[] = messagesRef.current
      .filter((m) => !m.isStreaming && m.content.trim().length > 0 && !m.error)
      .slice(-10)
      .map((m) => ({ role: m.role, content: m.content }));

    const userMsg: ChatMessage = {
      id: makeId(),
      role: "user",
      content: query,
      sources: [],
    };
    const assistantId = makeId();
    const assistantMsg: ChatMessage = {
      id: assistantId,
      role: "assistant",
      content: "",
      sources: [],
      isStreaming: true,
    };

    setMessages((prev) => [...prev, userMsg, assistantMsg]);
    setIsStreaming(true);

    const controller = new AbortController();
    abortRef.current = controller;

    try {
      await streamChat(query, history, {
        signal: controller.signal,
        onSources: (sources: SourcePassage[]) => {
          setMessages((prev) => prev.map((m) => (m.id === assistantId ? { ...m, sources } : m)));
        },
        onToken: (token: string) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, content: m.content + token } : m))
          );
        },
        onError: (message: string) => {
          setStreamError(message);
          setMessages((prev) =>
            prev.map((m) =>
              m.id === assistantId
                ? {
                    ...m,
                    error: message,
                    isStreaming: false,
                  }
                : m
            )
          );
        },
        onDone: (grounded?: boolean) => {
          setMessages((prev) =>
            prev.map((m) => (m.id === assistantId ? { ...m, grounded, isStreaming: false } : m))
          );
        },
      });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        setMessages((prev) =>
          prev.map((m) => (m.id === assistantId ? { ...m, isStreaming: false } : m))
        );
        return;
      }

      const message =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
            ? err.message
            : "Failed to connect to chat service.";
      setStreamError(message);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === assistantId
            ? {
                ...m,
                error: message,
                isStreaming: false,
              }
            : m
        )
      );
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
      setIsStreaming(false);
    }
  }, []);

  return {
    messages,
    isStreaming,
    streamError,
    sendMessage,
    stop,
    resetChat,
    clearError,
  };
}
