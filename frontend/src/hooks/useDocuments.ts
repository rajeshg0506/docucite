import { useCallback, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ApiError,
  deleteDocument,
  getHealth,
  listDocuments,
  uploadSingleDocument,
} from "../api/client";
import type { UploadQueueItem } from "../types";

export const ALLOWED_EXTENSIONS = [".pdf", ".txt", ".md", ".docx"] as const;
export const MAX_FILE_SIZE_MB = 20;
export const MAX_FILE_SIZE_BYTES = MAX_FILE_SIZE_MB * 1024 * 1024;

export function validateClientFile(file: File): string | null {
  const lower = file.name.toLowerCase();
  const dotIdx = lower.lastIndexOf(".");
  const ext = dotIdx >= 0 ? lower.slice(dotIdx) : "";

  if (!ALLOWED_EXTENSIONS.includes(ext as (typeof ALLOWED_EXTENSIONS)[number])) {
    return `Unsupported file type "${ext || "unknown"}". Allowed: .pdf, .txt, .md, .docx.`;
  }

  if (file.size === 0) {
    return "File is empty.";
  }

  if (file.size > MAX_FILE_SIZE_BYTES) {
    return `File exceeds the ${MAX_FILE_SIZE_MB} MB limit.`;
  }

  return null;
}

export function useHealth() {
  return useQuery({
    queryKey: ["health"],
    queryFn: getHealth,
    retry: 1,
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  });
}

export function useDocuments() {
  const queryClient = useQueryClient();
  const [uploadQueue, setUploadQueue] = useState<UploadQueueItem[]>([]);

  const documentsQuery = useQuery({
    queryKey: ["documents"],
    queryFn: listDocuments,
    retry: 1,
  });

  const deleteMutation = useMutation({
    mutationFn: deleteDocument,
    onSuccess: async () => {
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: ["documents"] }),
        queryClient.invalidateQueries({ queryKey: ["health"] }),
      ]);
    },
  });

  const updateQueueItem = useCallback((id: string, patch: Partial<UploadQueueItem>) => {
    setUploadQueue((prev) => prev.map((item) => (item.id === id ? { ...item, ...patch } : item)));
  }, []);

  const dismissUploadItem = useCallback((id: string) => {
    setUploadQueue((prev) => prev.filter((item) => item.id !== id));
  }, []);

  const uploadFiles = useCallback(
    async (files: File[]) => {
      if (files.length === 0) return;

      const entries = files.map((file) => {
        const validationError = validateClientFile(file);
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
        return {
          file,
          item: {
            id,
            filename: file.name,
            sizeBytes: file.size,
            status: validationError ? ("failed" as const) : ("uploading" as const),
            progress: validationError ? 0 : 5,
            reason: validationError ?? undefined,
          } satisfies UploadQueueItem,
        };
      });

      setUploadQueue((prev) => [...entries.map((e) => e.item), ...prev]);

      let anySucceeded = false;

      for (const { file, item } of entries) {
        if (item.status === "failed") continue;

        try {
          const res = await uploadSingleDocument(file, {
            onProgress: (pct) => updateQueueItem(item.id, { progress: pct, status: "uploading" }),
            onIndexing: () => updateQueueItem(item.id, { progress: 100, status: "indexing" }),
          });

          if (res.status === "ready" || res.status === "duplicate") {
            anySucceeded = true;
            updateQueueItem(item.id, {
              status: res.status,
              progress: 100,
              reason: res.reason ?? undefined,
            });
          } else {
            updateQueueItem(item.id, {
              status: "failed",
              reason: res.reason ?? "Failed to index document.",
            });
          }
        } catch (err) {
          const message =
            err instanceof ApiError
              ? err.message
              : err instanceof Error
                ? err.message
                : "Upload failed.";
          updateQueueItem(item.id, {
            status: "failed",
            reason: message,
          });
        }
      }

      if (anySucceeded) {
        await Promise.all([
          queryClient.invalidateQueries({ queryKey: ["documents"] }),
          queryClient.invalidateQueries({ queryKey: ["health"] }),
        ]);
      }
    },
    [queryClient, updateQueueItem]
  );

  return {
    documents: documentsQuery.data ?? [],
    isLoading: documentsQuery.isLoading,
    isError: documentsQuery.isError,
    error: documentsQuery.error,
    refetch: documentsQuery.refetch,
    deleteDocument: deleteMutation.mutateAsync,
    isDeletingId: deleteMutation.isPending ? deleteMutation.variables : null,
    deleteError: deleteMutation.error,
    uploadQueue,
    uploadFiles,
    dismissUploadItem,
  };
}
