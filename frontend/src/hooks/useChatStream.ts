import { useCallback, useRef, useState } from "react";
import { ApiError, streamChat, type StreamChatOptions } from "../api/client";
import type { ChatHistoryMessage, ChatMessage, FeedbackVote, SourcePassage } from "../types";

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

  const resetChat = useCallback((initialMessages: ChatMessage[] = []) => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsStreaming(false);
    setStreamError(null);
    setMessages(initialMessages);
  }, []);

  const clearError = useCallback(() => {
    setStreamError(null);
  }, []);

  const setFeedback = useCallback((messageId: string, vote: FeedbackVote | undefined) => {
    setMessages((prev) =>
      prev.map((msg) => (msg.id === messageId ? { ...msg, feedback: vote } : msg))
    );
  }, []);

  const runStreamTurn = useCallback(
    async (query: string, baseMessages: ChatMessage[], options: StreamChatOptions = {}) => {
      if (!query || abortRef.current) return;
      setStreamError(null);

      const history: ChatHistoryMessage[] = baseMessages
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

      setMessages([...baseMessages, userMsg, assistantMsg]);
      setIsStreaming(true);

      const controller = new AbortController();
      abortRef.current = controller;

      try {
        await streamChat(
          query,
          history,
          {
            signal: controller.signal,
            onSources: (sources: SourcePassage[]) => {
              setMessages((prev) =>
                prev.map((m) => (m.id === assistantId ? { ...m, sources } : m))
              );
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
          },
          options
        );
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
    },
    []
  );

  const sendMessage = useCallback(
    async (rawText: string, options: StreamChatOptions = {}) => {
      const query = rawText.trim();
      await runStreamTurn(query, messagesRef.current, options);
    },
    [runStreamTurn]
  );

  const regenerateLast = useCallback(
    async (options: StreamChatOptions = {}) => {
      if (abortRef.current) return;
      const current = messagesRef.current;
      let lastUserIdx = -1;
      for (let i = current.length - 1; i >= 0; i -= 1) {
        if (current[i].role === "user") {
          lastUserIdx = i;
          break;
        }
      }
      if (lastUserIdx < 0) return;
      const prompt = current[lastUserIdx].content.trim();
      const baseMessages = current.slice(0, lastUserIdx);
      await runStreamTurn(prompt, baseMessages, options);
    },
    [runStreamTurn]
  );

  const editAndResend = useCallback(
    async (messageId: string, newText: string, options: StreamChatOptions = {}) => {
      if (abortRef.current) return;
      const trimmed = newText.trim();
      if (!trimmed) return;
      const current = messagesRef.current;
      const idx = current.findIndex((m) => m.id === messageId && m.role === "user");
      if (idx < 0) return;
      await runStreamTurn(trimmed, current.slice(0, idx), options);
    },
    [runStreamTurn]
  );

  return {
    messages,
    isStreaming,
    streamError,
    sendMessage,
    regenerateLast,
    editAndResend,
    setFeedback,
    stop,
    resetChat,
    clearError,
  };
}
