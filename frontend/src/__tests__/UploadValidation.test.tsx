import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { UploadButton } from "../components/UploadButton";
import { MAX_FILE_SIZE_BYTES, useDocuments, validateClientFile } from "../hooks/useDocuments";

function UploadHarness() {
  const { uploadQueue, uploadFiles, dismissUploadItem } = useDocuments();
  return (
    <UploadButton
      onFilesSelected={(files) => void uploadFiles(files)}
      uploadQueue={uploadQueue}
      onDismissItem={dismissUploadItem}
    />
  );
}

describe("Upload validation", () => {
  it("validates allowed file extensions and 20 MB limit", () => {
    const badType = new File(["binary"], "script.exe", { type: "application/octet-stream" });
    expect(validateClientFile(badType)).toMatch(/Unsupported file type/i);

    const emptyFile = new File([], "empty.txt", { type: "text/plain" });
    expect(validateClientFile(emptyFile)).toMatch(/empty/i);

    const hugeFile = {
      name: "large.pdf",
      size: MAX_FILE_SIZE_BYTES + 1,
    } as File;
    expect(validateClientFile(hugeFile)).toMatch(/exceeds the 20 MB limit/i);

    const validMd = new File(["# Heading\nContent"], "notes.md", { type: "text/markdown" });
    expect(validateClientFile(validMd)).toBeNull();
  });

  it("displays failed status immediately for invalid file types without uploading", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValue(new Response(JSON.stringify({ documents: [] }), { status: 200 }));

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    });
    const user = userEvent.setup({ applyAccept: false });

    render(
      <QueryClientProvider client={queryClient}>
        <UploadHarness />
      </QueryClientProvider>
    );

    const input = screen.getByTestId("file-upload-input") as HTMLInputElement;
    const invalidFile = new File(["MZ"], "payload.exe", { type: "application/octet-stream" });

    await user.upload(input, invalidFile);

    expect(await screen.findByText("payload.exe")).toBeInTheDocument();
    expect(screen.getByText(/Unsupported file type/i)).toBeInTheDocument();
    expect(screen.getByText("failed")).toBeInTheDocument();

    fetchSpy.mockRestore();
  });
});
