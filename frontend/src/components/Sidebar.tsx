import { useEffect, useState } from "react";
import {
  BookMarked,
  Check,
  MessageSquare,
  Moon,
  Pencil,
  Plus,
  Search,
  Sun,
  Trash2,
  X,
} from "lucide-react";
import type { DocumentMetadata, SavedConversation, UploadQueueItem } from "../types";
import { DocumentList } from "./DocumentList";
import { UploadButton } from "./UploadButton";

interface SidebarProps {
  appName: string;
  documents: DocumentMetadata[];
  isLoadingDocuments: boolean;
  deletingId: string | null;
  uploadQueue: UploadQueueItem[];
  selectedDocIds: string[];
  conversations: SavedConversation[];
  activeConversationId: string;
  isOpenMobile: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onSelectConversation: (id: string) => void;
  onRenameConversation: (id: string, title: string) => void;
  onDeleteConversation: (id: string) => void;
  onUploadFiles: (files: File[]) => void;
  onDismissUploadItem: (id: string) => void;
  onToggleDocScope: (id: string) => void;
  onClearDocScope: () => void;
  onPreviewDocument: (id: string) => void;
  onDeleteDocument: (id: string) => void;
}

export function Sidebar({
  appName,
  documents,
  isLoadingDocuments,
  deletingId,
  uploadQueue,
  selectedDocIds,
  conversations,
  activeConversationId,
  isOpenMobile,
  theme,
  onToggleTheme,
  onCloseMobile,
  onNewChat,
  onSelectConversation,
  onRenameConversation,
  onDeleteConversation,
  onUploadFiles,
  onDismissUploadItem,
  onToggleDocScope,
  onClearDocScope,
  onPreviewDocument,
  onDeleteDocument,
}: SidebarProps) {
  const [activeTab, setActiveTab] = useState<"documents" | "chats">("documents");
  const [docFilter, setDocFilter] = useState("");
  const [chatFilter, setChatFilter] = useState("");
  const [editingChatId, setEditingChatId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState("");

  useEffect(() => {
    if (!isOpenMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpenMobile, onCloseMobile]);

  const filteredDocuments = docFilter.trim()
    ? documents.filter((d) => d.filename.toLowerCase().includes(docFilter.trim().toLowerCase()))
    : documents;

  const filteredConversations = chatFilter.trim()
    ? conversations.filter((c) => c.title.toLowerCase().includes(chatFilter.trim().toLowerCase()))
    : conversations;

  const commitRename = () => {
    if (editingChatId && editingTitle.trim()) {
      onRenameConversation(editingChatId, editingTitle.trim());
    }
    setEditingChatId(null);
    setEditingTitle("");
  };

  const content = (
    <div className="flex h-full flex-col bg-[var(--bg-elevated)]">
      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-3">
        <div className="flex items-center gap-2">
          <BookMarked className="h-5 w-5 text-[var(--accent)]" aria-hidden="true" />
          <span className="text-base font-semibold tracking-tight text-[var(--text-primary)]">
            {appName}
          </span>
        </div>

        <div className="flex items-center gap-1">
          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
            className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
          >
            {theme === "dark" ? (
              <Sun className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Moon className="h-4 w-4" aria-hidden="true" />
            )}
          </button>
          <button
            type="button"
            onClick={onCloseMobile}
            aria-label="Close sidebar"
            className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] md:hidden"
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>
      </div>

      <div className="p-3 space-y-2.5 border-b border-[var(--border-subtle)]">
        <button
          type="button"
          onClick={() => {
            onNewChat();
            onCloseMobile();
          }}
          className="flex w-full items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-semibold text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-subtle)]"
        >
          <Plus className="h-3.5 w-3.5" aria-hidden="true" />
          <span>New chat</span>
        </button>

        <div
          className="grid grid-cols-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5 text-xs"
          role="tablist"
          aria-label="Sidebar sections"
        >
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "documents"}
            onClick={() => setActiveTab("documents")}
            className={`rounded-md py-1.5 font-medium transition-colors ${
              activeTab === "documents"
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Documents ({documents.length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === "chats"}
            onClick={() => setActiveTab("chats")}
            className={`rounded-md py-1.5 font-medium transition-colors ${
              activeTab === "chats"
                ? "bg-[var(--accent)] text-[var(--accent-ink)]"
                : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            }`}
          >
            Chats ({conversations.length})
          </button>
        </div>
      </div>

      {activeTab === "documents" ? (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="p-3 pb-2 space-y-2.5">
            <UploadButton
              onFilesSelected={onUploadFiles}
              uploadQueue={uploadQueue}
              onDismissItem={onDismissUploadItem}
            />

            {documents.length > 1 && (
              <div className="relative">
                <Search
                  className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <input
                  type="search"
                  value={docFilter}
                  onChange={(e) => setDocFilter(e.target.value)}
                  placeholder="Filter documents..."
                  aria-label="Filter documents"
                  className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
                />
              </div>
            )}
          </div>

          <div className="flex-1 overflow-y-auto px-3 pb-3">
            {documents.length > 0 && (
              <div className="mb-2 flex items-center justify-between px-1">
                <span className="text-[11px] font-medium text-[var(--text-muted)]">
                  {selectedDocIds.length > 0
                    ? `Scoped to ${selectedDocIds.length} selected`
                    : "Check to scope search"}
                </span>
                {selectedDocIds.length > 0 && (
                  <button
                    type="button"
                    onClick={onClearDocScope}
                    className="text-[11px] font-semibold text-[var(--accent)] hover:underline"
                  >
                    Search all
                  </button>
                )}
              </div>
            )}

            <DocumentList
              documents={filteredDocuments}
              isLoading={isLoadingDocuments}
              deletingId={deletingId}
              selectedIds={selectedDocIds}
              onToggleSelect={onToggleDocScope}
              onPreview={onPreviewDocument}
              onDelete={onDeleteDocument}
            />
          </div>
        </div>
      ) : (
        <div className="flex flex-1 flex-col overflow-hidden">
          <div className="p-3 pb-2">
            <div className="relative">
              <Search
                className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]"
                aria-hidden="true"
              />
              <input
                type="search"
                value={chatFilter}
                onChange={(e) => setChatFilter(e.target.value)}
                placeholder="Search saved chats..."
                aria-label="Search saved chats"
                className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] py-1.5 pl-8 pr-2.5 text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-[var(--accent)] focus:outline-none"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto px-3 pb-3">
            {filteredConversations.length === 0 ? (
              <p className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-4 text-center text-xs text-[var(--text-muted)]">
                {conversations.length === 0
                  ? "No saved chats yet. Start asking questions to save history."
                  : "No chats match your search."}
              </p>
            ) : (
              <ul className="space-y-1.5" aria-label="Saved conversations">
                {filteredConversations.map((chat) => {
                  const isActive = chat.id === activeConversationId;
                  const isEditing = editingChatId === chat.id;
                  return (
                    <li
                      key={chat.id}
                      className={`group flex items-center justify-between gap-1.5 rounded-lg border px-2.5 py-2 transition-colors ${
                        isActive
                          ? "border-[var(--accent)] bg-[var(--accent-soft)]/50"
                          : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--border-strong)]"
                      }`}
                    >
                      {isEditing ? (
                        <div className="flex flex-1 items-center gap-1">
                          <input
                            type="text"
                            value={editingTitle}
                            onChange={(e) => setEditingTitle(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitRename();
                              if (e.key === "Escape") setEditingChatId(null);
                            }}
                            aria-label="Rename conversation"
                            autoFocus
                            className="min-w-0 flex-1 rounded border border-[var(--accent)] bg-[var(--bg-surface)] px-1.5 py-0.5 text-xs text-[var(--text-primary)] focus:outline-none"
                          />
                          <button
                            type="button"
                            onClick={commitRename}
                            aria-label="Save conversation name"
                            className="rounded p-1 text-[var(--accent)] hover:bg-[var(--bg-elevated)]"
                          >
                            <Check className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => {
                              onSelectConversation(chat.id);
                              onCloseMobile();
                            }}
                            className="flex min-w-0 flex-1 items-start gap-2 text-left"
                          >
                            <MessageSquare
                              className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[var(--accent)]"
                              aria-hidden="true"
                            />
                            <div className="min-w-0">
                              <p className="truncate text-xs font-medium text-[var(--text-primary)]">
                                {chat.title}
                              </p>
                              <p className="text-[11px] text-[var(--text-muted)]">
                                {chat.messages.length}{" "}
                                {chat.messages.length === 1 ? "message" : "messages"}
                              </p>
                            </div>
                          </button>

                          <div className="flex shrink-0 items-center gap-0.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingChatId(chat.id);
                                setEditingTitle(chat.title);
                              }}
                              aria-label={`Rename ${chat.title}`}
                              className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
                            >
                              <Pencil className="h-3 w-3" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => onDeleteConversation(chat.id)}
                              aria-label={`Delete ${chat.title}`}
                              className="rounded-md p-1 text-[var(--text-muted)] hover:bg-[var(--danger-soft)] hover:text-[var(--danger)]"
                            >
                              <Trash2 className="h-3 w-3" aria-hidden="true" />
                            </button>
                          </div>
                        </>
                      )}
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>
      )}
    </div>
  );

  return (
    <>
      <aside
        aria-label="Document library and navigation"
        className="hidden md:flex md:w-72 lg:w-80 md:shrink-0 md:flex-col md:border-r md:border-[var(--border-subtle)]"
      >
        {content}
      </aside>

      {isOpenMobile && (
        <div className="fixed inset-0 z-50 flex md:hidden" role="dialog" aria-modal="true">
          <div className="fixed inset-0 bg-black/45" onClick={onCloseMobile} aria-hidden="true" />
          <aside
            aria-label="Document library drawer"
            className="relative z-10 flex h-full w-80 max-w-[85vw] flex-col border-r border-[var(--border-subtle)] shadow-2xl"
          >
            {content}
          </aside>
        </div>
      )}
    </>
  );
}
