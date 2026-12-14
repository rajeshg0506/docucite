import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useChatStream } from "../hooks/useChatStream";

function makeSseResponse(chunks: string[]): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const chunk of chunks) {
        controller.enqueue(encoder.encode(chunk));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status: 200,
    headers: { "Content-Type": "text/event-stream" },
  });
}

describe("useChatStream", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("accumulates sources and streamed tokens until done", async () => {
    const sseChunks = [
      'event: sources\ndata: {"sources":[{"index":1,"document_id":"d1","filename":"guide.pdf","page":2,"chunk_index":0,"score":0.91,"text":"Uptime SLA is 99.9%."}]}\n\n',
      'event: token\ndata: {"token":"The SLA "}\n\n',
      'event: token\ndata: {"token":"is 99.9% [1]."}\n\n',
      'event: done\ndata: {"grounded":true}\n\n',
    ];
    vi.spyOn(globalThis, "fetch").mockResolvedValue(makeSseResponse(sseChunks));

    const { result } = renderHook(() => useChatStream());

    await act(async () => {
      await result.current.sendMessage("What is the SLA?");
    });

    expect(result.current.isStreaming).toBe(false);
    expect(result.current.streamError).toBeNull();
    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages[0].content).toBe("What is the SLA?");
    expect(result.current.messages[1].content).toBe("The SLA is 99.9% [1].");
    expect(result.current.messages[1].sources).toHaveLength(1);
    expect(result.current.messages[1].sources[0].filename).toBe("guide.pdf");
  });

  it("captures stream error events cleanly", async () => {
    const sseChunks = [
      'event: sources\ndata: {"sources":[]}\n\n',
      'event: error\ndata: {"code":"GENERATION_ERROR","message":"Upstream model unavailable."}\n\n',
      'event: done\ndata: {"grounded":false}\n\n',
    ];
    vi.spyOn(globalThis, "fetch").mockResolvedValue(makeSseResponse(sseChunks));

    const { result } = renderHook(() => useChatStream());

    await act(async () => {
      await result.current.sendMessage("Tell me more");
    });

    expect(result.current.streamError).toBe("Upstream model unavailable.");
    expect(result.current.messages[1].error).toBe("Upstream model unavailable.");
    expect(result.current.isStreaming).toBe(false);
  });

  it("aborts an active stream when stop is called", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation((_url, init) => {
      const signal = init?.signal as AbortSignal | undefined;
      return new Promise((_resolve, reject) => {
        signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    });

    const { result } = renderHook(() => useChatStream());

    act(() => {
      void result.current.sendMessage("Long running query");
    });

    await waitFor(() => {
      expect(result.current.isStreaming).toBe(true);
    });

    act(() => {
      result.current.stop();
    });

    await waitFor(() => {
      expect(result.current.isStreaming).toBe(false);
    });
    expect(result.current.streamError).toBeNull();
  });
});
