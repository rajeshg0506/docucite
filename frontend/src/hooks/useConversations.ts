import { useCallback, useEffect, useState } from "react";
import type { ChatMessage, SavedConversation } from "../types";

const STORAGE_KEY = "docucite-conversations-v1";
const MAX_SAVED_CHATS = 40;

function makeChatId(): string {
  return `chat-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
}

function loadConversations(): SavedConversation[] {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as SavedConversation[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function deriveTitle(messages: ChatMessage[], fallback = "New chat"): string {
  const firstUser = messages.find((m) => m.role === "user" && m.content.trim().length > 0);
  if (!firstUser) return fallback;
  const clean = firstUser.content.trim().replace(/\s+/g, " ");
  return clean.length > 48 ? `${clean.slice(0, 45)}...` : clean;
}

export function formatConversationMarkdown(title: string, messages: ChatMessage[]): string {
  const lines: string[] = [`# ${title}`, ""];
  for (const msg of messages) {
    if (msg.role === "user") {
      lines.push("## Question", "", msg.content.trim(), "");
    } else {
      lines.push("## Answer", "", msg.content.trim() || "_No response_", "");
      if (msg.sources.length > 0) {
        lines.push("### Sources", "");
        for (const src of msg.sources) {
          const pageLabel = src.page !== null ? ` (Page ${src.page})` : "";
          const pct = Math.round(src.score * 100);
          lines.push(`- **[${src.index}]** ${src.filename}${pageLabel} — ${pct}% match`);
        }
        lines.push("");
      }
    }
  }
  return lines.join("\n");
}

export function useConversations() {
  const [conversations, setConversations] = useState<SavedConversation[]>(loadConversations);
  const [activeId, setActiveId] = useState<string>(() => makeChatId());

  useEffect(() => {
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify(conversations.slice(0, MAX_SAVED_CHATS))
      );
    } catch {
      // Ignore storage quota errors
    }
  }, [conversations]);

  const syncActiveMessages = useCallback(
    (messages: ChatMessage[]) => {
      if (messages.length === 0) return;
      const cleanMessages = messages.map((m) => ({ ...m, isStreaming: false }));
      const now = new Date().toISOString();

      setConversations((prev) => {
        const existingIdx = prev.findIndex((c) => c.id === activeId);
        if (existingIdx >= 0) {
          const existing = prev[existingIdx];
          const updated: SavedConversation = {
            ...existing,
            title: existing.title === "New chat" ? deriveTitle(cleanMessages) : existing.title,
            updatedAt: now,
            messages: cleanMessages,
          };
          const rest = prev.filter((c) => c.id !== activeId);
          return [updated, ...rest];
        }
        const created: SavedConversation = {
          id: activeId,
          title: deriveTitle(cleanMessages),
          createdAt: now,
          updatedAt: now,
          messages: cleanMessages,
        };
        return [created, ...prev].slice(0, MAX_SAVED_CHATS);
      });
    },
    [activeId]
  );

  const startNewChat = useCallback(() => {
    const newId = makeChatId();
    setActiveId(newId);
    return newId;
  }, []);

  const selectConversation = useCallback(
    (id: string): ChatMessage[] | null => {
      const target = conversations.find((c) => c.id === id);
      if (!target) return null;
      setActiveId(target.id);
      return target.messages;
    },
    [conversations]
  );

  const renameConversation = useCallback((id: string, title: string) => {
    const trimmed = title.trim();
    if (!trimmed) return;
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title: trimmed } : c)));
  }, []);

  const deleteConversation = useCallback(
    (id: string) => {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (id === activeId) {
        setActiveId(makeChatId());
      }
    },
    [activeId]
  );

  const activeConversation = conversations.find((c) => c.id === activeId) ?? null;

  return {
    conversations,
    activeId,
    activeTitle: activeConversation?.title ?? "New chat",
    syncActiveMessages,
    startNewChat,
    selectConversation,
    renameConversation,
    deleteConversation,
  };
}
