import { useEffect } from "react";
import { BookMarked, Moon, Plus, Sun, X } from "lucide-react";
import type { DocumentMetadata, UploadQueueItem } from "../types";
import { DocumentList } from "./DocumentList";
import { UploadButton } from "./UploadButton";

interface SidebarProps {
  appName: string;
  documents: DocumentMetadata[];
  isLoadingDocuments: boolean;
  deletingId: string | null;
  uploadQueue: UploadQueueItem[];
  isOpenMobile: boolean;
  theme: "light" | "dark";
  onToggleTheme: () => void;
  onCloseMobile: () => void;
  onNewChat: () => void;
  onUploadFiles: (files: File[]) => void;
  onDismissUploadItem: (id: string) => void;
  onDeleteDocument: (id: string) => void;
}

export function Sidebar({
  appName,
  documents,
  isLoadingDocuments,
  deletingId,
  uploadQueue,
  isOpenMobile,
  theme,
  onToggleTheme,
  onCloseMobile,
  onNewChat,
  onUploadFiles,
  onDismissUploadItem,
  onDeleteDocument,
}: SidebarProps) {
  useEffect(() => {
    if (!isOpenMobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onCloseMobile();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpenMobile, onCloseMobile]);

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

      <div className="p-3 space-y-3 border-b border-[var(--border-subtle)]">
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

        <UploadButton
          onFilesSelected={onUploadFiles}
          uploadQueue={uploadQueue}
          onDismissItem={onDismissUploadItem}
        />
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-3">
        <div className="mb-2 flex items-center justify-between px-1">
          <h2 className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
            Documents ({documents.length})
          </h2>
        </div>
        <DocumentList
          documents={documents}
          isLoading={isLoadingDocuments}
          deletingId={deletingId}
          onDelete={onDeleteDocument}
        />
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop persistent sidebar */}
      <aside
        aria-label="Document library and navigation"
        className="hidden md:flex md:w-72 lg:w-80 md:shrink-0 md:flex-col md:border-r md:border-[var(--border-subtle)]"
      >
        {content}
      </aside>

      {/* Mobile collapsible drawer */}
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
