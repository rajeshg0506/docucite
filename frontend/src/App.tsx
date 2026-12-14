import { useCallback, useEffect, useState } from "react";
import { Menu, Moon, Sun } from "lucide-react";
import { ChatThread } from "./components/ChatThread";
import { Composer } from "./components/Composer";
import { EmptyState } from "./components/EmptyState";
import { ErrorBanner } from "./components/ErrorBanner";
import { Sidebar } from "./components/Sidebar";
import { SourcePanel } from "./components/SourcePanel";
import { useChatStream } from "./hooks/useChatStream";
import { useDocuments, useHealth } from "./hooks/useDocuments";
import type { SourcePassage } from "./types";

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

  const { messages, isStreaming, streamError, sendMessage, stop, resetChat, clearError } =
    useChatStream();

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

  const toggleTheme = useCallback(() => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  }, []);

  const handleSelectSource = useCallback((source: SourcePassage, allSources: SourcePassage[]) => {
    setSelectedSource(source);
    setSelectedSourcesGroup(allSources);
  }, []);

  const handleCloseSource = useCallback(() => {
    setSelectedSource(null);
  }, []);

  const handleNewChat = useCallback(() => {
    resetChat();
    setSelectedSource(null);
    setSelectedSourcesGroup([]);
  }, [resetChat]);

  const handleDeleteDocument = useCallback(
    async (id: string) => {
      await deleteDocument(id);
      if (selectedSource?.document_id === id) {
        setSelectedSource(null);
      }
    },
    [deleteDocument, selectedSource]
  );

  const isOffline = healthQuery.isError || isDocumentsError;
  const hasDocuments = documents.length > 0;
  const appName = "DocuCite";

  const handleRetryConnection = useCallback(() => {
    void healthQuery.refetch();
    void refetchDocuments();
  }, [healthQuery, refetchDocuments]);

  return (
    <div className="flex h-full w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <Sidebar
        appName={appName}
        documents={documents}
        isLoadingDocuments={isLoadingDocuments}
        deletingId={isDeletingId}
        uploadQueue={uploadQueue}
        isOpenMobile={mobileDrawerOpen}
        theme={theme}
        onToggleTheme={toggleTheme}
        onCloseMobile={() => setMobileDrawerOpen(false)}
        onNewChat={handleNewChat}
        onUploadFiles={uploadFiles}
        onDismissUploadItem={dismissUploadItem}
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

          <div className="flex items-center gap-2">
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
                hasDocuments={hasDocuments}
                uploadQueue={uploadQueue}
                onFilesSelected={uploadFiles}
                onDismissUploadItem={dismissUploadItem}
                onSelectPrompt={(prompt) => void sendMessage(prompt)}
              />
            ) : (
              <ChatThread
                messages={messages}
                activeSource={selectedSource}
                onSelectSource={handleSelectSource}
              />
            )}

            <Composer
              hasDocuments={hasDocuments}
              isStreaming={isStreaming}
              isOffline={isOffline}
              onSend={(text) => void sendMessage(text)}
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
    </div>
  );
}

export default App;
