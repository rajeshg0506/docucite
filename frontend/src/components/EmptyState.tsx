import { BookOpen, Eye, FileText } from "lucide-react";
import type { DocumentMetadata, UploadQueueItem } from "../types";
import { UploadButton } from "./UploadButton";

interface EmptyStateProps {
  documents: DocumentMetadata[];
  uploadQueue: UploadQueueItem[];
  onFilesSelected: (files: File[]) => void;
  onDismissUploadItem: (id: string) => void;
  onPreviewDocument: (id: string) => void;
  onSelectPrompt: (prompt: string) => void;
}

const SAMPLE_PROMPTS = [
  "Summarize the key takeaways from the uploaded documents.",
  "What dates, limits, or numerical thresholds are mentioned?",
  "List the main requirements or action items described.",
];

export function EmptyState({
  documents,
  uploadQueue,
  onFilesSelected,
  onDismissUploadItem,
  onPreviewDocument,
  onSelectPrompt,
}: EmptyStateProps) {
  const hasDocuments = documents.length > 0;

  return (
    <div className="flex flex-1 items-center justify-center overflow-y-auto px-4 py-10">
      <div className="mx-auto max-w-lg text-center space-y-5">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-[var(--accent)]">
          {hasDocuments ? (
            <BookOpen className="h-6 w-6" aria-hidden="true" />
          ) : (
            <FileText className="h-6 w-6" aria-hidden="true" />
          )}
        </div>

        {hasDocuments ? (
          <>
            <div className="space-y-2">
              <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                Ask your documents
              </h1>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                Every answer is grounded in your indexed files and includes clickable source
                citations you can inspect side-by-side.
              </p>
            </div>

            <div className="flex flex-wrap justify-center gap-1.5">
              {documents.slice(0, 5).map((doc) => (
                <button
                  key={doc.id}
                  type="button"
                  onClick={() => onPreviewDocument(doc.id)}
                  className="inline-flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 text-xs text-[var(--text-secondary)] transition-colors hover:border-[var(--accent)] hover:text-[var(--text-primary)]"
                >
                  <Eye className="h-3 w-3 text-[var(--accent)]" aria-hidden="true" />
                  <span className="max-w-[180px] truncate">{doc.filename}</span>
                </button>
              ))}
            </div>

            <div className="flex flex-col gap-2 pt-1 text-left">
              {SAMPLE_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  onClick={() => onSelectPrompt(prompt)}
                  className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-3 text-left text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--accent)] hover:bg-[var(--bg-elevated)]"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </>
        ) : (
          <>
            <div className="space-y-2">
              <h1 className="text-xl font-semibold tracking-tight text-[var(--text-primary)]">
                Start by adding a document
              </h1>
              <p className="text-sm leading-relaxed text-[var(--text-secondary)]">
                Upload PDF, Word (.docx), Markdown, or plain text files. Once indexed, you can ask
                questions and verify every claim against exact source passages.
              </p>
            </div>

            <div className="flex justify-center pt-1">
              <UploadButton
                compact
                onFilesSelected={onFilesSelected}
                uploadQueue={uploadQueue}
                onDismissItem={onDismissUploadItem}
              />
            </div>
          </>
        )}
      </div>
    </div>
  );
}
