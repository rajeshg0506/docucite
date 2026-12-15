import { useCallback, useEffect, useMemo, useState, type DragEvent } from "react";
import { Download, Keyboard, Menu, Moon, Sun, Upload } from "lucide-react";
import { ChatThread } from "./components/ChatThread";
import { Composer } from "./components/Composer";
import { DocumentPreviewModal } from "./components/DocumentPreviewModal";
import { EmptyState } from "./components/EmptyState";
import { ErrorBanner } from "./components/ErrorBanner";
import { ShortcutsModal } from "./components/ShortcutsModal";
import { Sidebar } from "./components/Sidebar";
import { SourcePanel } from "./components/SourcePanel";
import { useChatStream } from "./hooks/useChatStream";
import { formatConversationMarkdown, useConversations } from "./hooks/useConversations";
import { useDocuments, useHealth } from "./hooks/useDocuments";
import type { AnswerMode, DetailLevel, SourcePassage } from "./types";

const THEME_STORAGE_KEY = "docucite-theme";

function resolveInitialTheme(): "light" | "dark" {
  try {
    const saved = window.localStorage.getItem(THEME_STORAGE_KEY);
    if (saved === "light" || saved === "dark") {
      return saved;
    }
  } catch {
    // Ignore storage restriction
  }
  return window.matchMedia?.("(prefers-color-scheme: dark)").matches ? "dark" : "light";
}

export function App() {
  const [theme, setTheme] = useState<"light" | "dark">(resolveInitialTheme);
  const [mobileDrawerOpen, setMobileDrawerOpen] = useState(false);
  const [selectedSource, setSelectedSource] = useState<SourcePassage | null>(null);
  const [selectedSourcesGroup, setSelectedSourcesGroup] = useState<SourcePassage[]>([]);
  const [scopedDocIds, setScopedDocIds] = useState<string[]>([]);
  const [answerMode, setAnswerMode] = useState<AnswerMode>("hybrid");
  const [detailLevel, setDetailLevel] = useState<DetailLevel>("detailed");
  const [previewDocId, setPreviewDocId] = useState<string | null>(null);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [windowDragOver, setWindowDragOver] = useState(false);

  const healthQuery = useHealth();
  const {
    documents,
    isLoading: isLoadingDocuments,
    isError: isDocumentsError,
    refetch: refetchDocuments,
    deleteDocument,
    isDeletingId,
    deleteError,
    uploadQueue,
    uploadFiles,
    dismissUploadItem,
  } = useDocuments();

  const {
    conversations,
    activeId,
    activeTitle,
    syncActiveMessages,
    startNewChat,
    selectConversation,
    renameConversation,
    deleteConversation,
  } = useConversations();

  const {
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
  } = useChatStream();

  useEffect(() => {
    const root = document.documentElement;
    if (theme === "dark") {
      root.classList.add("dark");
    } else {
      root.classList.remove("dark");
    }
    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, theme);
    } catch {
      // Ignore storage restriction
    }
  }, [theme]);

  // Persist completed messages to localStorage history
  useEffect(() => {
    if (!isStreaming && messages.length > 0) {
      syncActiveMessages(messages);
    }
  }, [isStreaming, messages, syncActiveMessages]);

  // Keep scopedDocIds pruned to existing documents
  useEffect(() => {
    const validIds = new Set(documents.map((d) => d.id));
    setScopedDocIds((prev) => {
      const next = prev.filter((id) => validIds.has(id));
      return next.length === prev.length ? prev : next;
    });
  }, [documents]);

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const handleNewChat = useCallback(() => {
    startNewChat();
    resetChat([]);
    setSelectedSource(null);
    setSelectedSourcesGroup([]);
  }, [resetChat, startNewChat]);

  useEffect(() => {
    const handleGlobalKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isInputFocused =
        target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;

      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "o") {
        e.preventDefault();
        handleNewChat();
        return;
      }
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === "l") {
        e.preventDefault();
        toggleTheme();
        return;
      }
      if (!isInputFocused && e.key === "/") {
        e.preventDefault();
        document.getElementById("chat-composer-input")?.focus();
        return;
      }
      if (!isInputFocused && e.key === "?") {
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", handleGlobalKey);
    return () => window.removeEventListener("keydown", handleGlobalKey);
  }, [handleNewChat, toggleTheme]);

  const handleSelectSource = useCallback((source: SourcePassage, allSources: SourcePassage[]) => {
    setSelectedSource(source);
    setSelectedSourcesGroup(allSources);
  }, []);

  const handleCloseSource = useCallback(() => {
    setSelectedSource(null);
  }, []);

  const handleSelectConversation = useCallback(
    (id: string) => {
      const saved = selectConversation(id);
      if (saved) {
        resetChat(saved);
        setSelectedSource(null);
        setSelectedSourcesGroup([]);
      }
    },
    [resetChat, selectConversation]
  );

  const handleDeleteConversation = useCallback(
    (id: string) => {
      deleteConversation(id);
      if (id === activeId) {
        resetChat([]);
        setSelectedSource(null);
        setSelectedSourcesGroup([]);
      }
    },
    [activeId, deleteConversation, resetChat]
  );

  const handleDeleteDocument = useCallback(
    async (id: string) => {
      await deleteDocument(id);
      if (selectedSource?.document_id === id) {
        setSelectedSource(null);
      }
      if (previewDocId === id) {
        setPreviewDocId(null);
      }
    },
    [deleteDocument, previewDocId, selectedSource]
  );

  const handleToggleDocScope = useCallback((id: string) => {
    setScopedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  }, []);

  const scopedDocuments = useMemo(
    () => documents.filter((doc) => scopedDocIds.includes(doc.id)),
    [documents, scopedDocIds]
  );

  const streamOptions = useMemo(
    () => ({
      documentIds: scopedDocIds.length > 0 ? scopedDocIds : null,
      mode: answerMode,
      detailLevel,
    }),
    [answerMode, detailLevel, scopedDocIds]
  );

  const handleExportMarkdown = useCallback(() => {
    if (messages.length === 0) return;
    const md = formatConversationMarkdown(activeTitle, messages);
    const blob = new Blob([md], { type: "text/markdown;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const safeTitle = activeTitle
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    link.download = `${safeTitle || "conversation"}.md`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  }, [activeTitle, messages]);

  const handleWindowDragOver = (e: DragEvent<HTMLDivElement>) => {
    if (e.dataTransfer.types.includes("Files")) {
      e.preventDefault();
      setWindowDragOver(true);
    }
  };

  const handleWindowDragLeave = (e: DragEvent<HTMLDivElement>) => {
    if (e.currentTarget === e.target) {
      setWindowDragOver(false);
    }
  };

  const handleWindowDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setWindowDragOver(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      void uploadFiles(files);
    }
  };

  const isOffline = healthQuery.isError || isDocumentsError;
  const hasDocuments = documents.length > 0;
  const appName = "DocuCite";

  const handleRetryConnection = useCallback(() => {
    void healthQuery.refetch();
    void refetchDocuments();
  }, [healthQuery, refetchDocuments]);

  return (
    <div
      className="relative flex h-full w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]"
      onDragOver={handleWindowDragOver}
      onDragLeave={handleWindowDragLeave}
      onDrop={handleWindowDrop}
    >
      {windowDragOver && (
        <div
          className="pointer-events-none fixed inset-0 z-50 flex items-center justify-center bg-black/45 backdrop-blur-[1px]"
          aria-hidden="true"
        >
          <div className="flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed border-[var(--accent)] bg-[var(--bg-surface)] px-8 py-6 shadow-2xl">
            <Upload className="h-8 w-8 text-[var(--accent)]" />
            <p className="text-sm font-semibold text-[var(--text-primary)]">
              Drop files to upload to {appName}
            </p>
            <p className="text-xs text-[var(--text-muted)]">Supports .pdf, .txt, .md, .docx</p>
          </div>
        </div>
      )}

      <Sidebar
        appName={appName}
        documents={documents}
        isLoadingDocuments={isLoadingDocuments}
        deletingId={isDeletingId}
        uploadQueue={uploadQueue}
        selectedDocIds={scopedDocIds}
        conversations={conversations}
        activeConversationId={activeId}
        isOpenMobile={mobileDrawerOpen}
        theme={theme}
        onToggleTheme={toggleTheme}
        onCloseMobile={() => setMobileDrawerOpen(false)}
        onNewChat={handleNewChat}
        onSelectConversation={handleSelectConversation}
        onRenameConversation={renameConversation}
        onDeleteConversation={handleDeleteConversation}
        onUploadFiles={uploadFiles}
        onDismissUploadItem={dismissUploadItem}
        onToggleDocScope={handleToggleDocScope}
        onClearDocScope={() => setScopedDocIds([])}
        onPreviewDocument={(id) => setPreviewDocId(id)}
        onDeleteDocument={handleDeleteDocument}
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar */}
        <header className="flex items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 md:hidden">
          <button
            type="button"
            onClick={() => setMobileDrawerOpen(true)}
            aria-label="Open document library"
            className="inline-flex items-center gap-2 rounded-md px-2 py-1 text-sm font-semibold text-[var(--text-primary)] hover:bg-[var(--bg-elevated)]"
          >
            <Menu className="h-4 w-4" aria-hidden="true" />
            <span>{appName}</span>
          </button>

          <div className="flex items-center gap-1.5">
            {messages.length > 0 && (
              <button
                type="button"
                onClick={handleExportMarkdown}
                aria-label="Export conversation as Markdown"
                className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
              </button>
            )}
            <span className="text-xs text-[var(--text-muted)]">
              {documents.length} {documents.length === 1 ? "doc" : "docs"}
            </span>
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
              className="rounded-md p-1.5 text-[var(--text-secondary)] hover:bg-[var(--bg-elevated)]"
            >
              {theme === "dark" ? (
                <Sun className="h-4 w-4" aria-hidden="true" />
              ) : (
                <Moon className="h-4 w-4" aria-hidden="true" />
              )}
            </button>
          </div>
        </header>

        {/* Desktop workspace header */}
        <header className="hidden items-center justify-between border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-6 py-2.5 md:flex">
          <div className="flex min-w-0 items-center gap-3">
            <h1 className="truncate text-sm font-semibold text-[var(--text-primary)]">
              {messages.length > 0 ? activeTitle : "New conversation"}
            </h1>
            {hasDocuments && (
              <span className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
                {scopedDocuments.length > 0
                  ? `Scoped: ${scopedDocuments.length} of ${documents.length} docs`
                  : `All ${documents.length} ${documents.length === 1 ? "doc" : "docs"}`}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {healthQuery.data?.model && (
              <span className="rounded-md bg-[var(--bg-elevated)] px-2 py-1 font-mono text-[11px] text-[var(--text-muted)]">
                {healthQuery.data.model}
              </span>
            )}
            <button
              type="button"
              onClick={handleExportMarkdown}
              disabled={messages.length === 0}
              aria-label="Export conversation as Markdown"
              className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1 text-xs font-medium text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Export .md</span>
            </button>
            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Open keyboard shortcuts"
              className="rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-1.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-elevated)] hover:text-[var(--text-primary)]"
            >
              <Keyboard className="h-3.5 w-3.5" aria-hidden="true" />
            </button>
          </div>
        </header>

        {isOffline && (
          <ErrorBanner
            message="Cannot reach the document server. Check that the backend is running."
            onRetry={handleRetryConnection}
          />
        )}

        {deleteError && (
          <ErrorBanner
            message={
              deleteError instanceof Error ? deleteError.message : "Failed to delete document."
            }
          />
        )}

        {streamError && !isOffline && <ErrorBanner message={streamError} onDismiss={clearError} />}

        <main className="flex min-h-0 flex-1 overflow-hidden">
          <div className="flex min-w-0 flex-1 flex-col">
            {messages.length === 0 ? (
              <EmptyState
                documents={documents}
                uploadQueue={uploadQueue}
                onFilesSelected={uploadFiles}
                onDismissUploadItem={dismissUploadItem}
                onPreviewDocument={(id) => setPreviewDocId(id)}
                onSelectPrompt={(prompt) => void sendMessage(prompt, streamOptions)}
              />
            ) : (
              <ChatThread
                messages={messages}
                activeSource={selectedSource}
                isStreaming={isStreaming}
                onSelectSource={handleSelectSource}
                onRegenerate={() => void regenerateLast(streamOptions)}
                onEditMessage={(id, text) => void editAndResend(id, text, streamOptions)}
                onFeedback={setFeedback}
              />
            )}

            <Composer
              hasDocuments={hasDocuments}
              isStreaming={isStreaming}
              isOffline={isOffline}
              answerMode={answerMode}
              detailLevel={detailLevel}
              scopedDocuments={scopedDocuments}
              onChangeAnswerMode={setAnswerMode}
              onChangeDetailLevel={setDetailLevel}
              onClearScope={() => setScopedDocIds([])}
              onSend={(text) => void sendMessage(text, streamOptions)}
              onStop={stop}
            />
          </div>

          <SourcePanel
            source={selectedSource}
            sources={selectedSourcesGroup}
            onSelectSource={(src) => setSelectedSource(src)}
            onClose={handleCloseSource}
          />
        </main>
      </div>

      <DocumentPreviewModal documentId={previewDocId} onClose={() => setPreviewDocId(null)} />
      <ShortcutsModal isOpen={shortcutsOpen} onClose={() => setShortcutsOpen(false)} />
    </div>
  );
}

export default App;
