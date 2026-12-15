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

  it("forwards scope/mode/detail options, supports regenerate, editAndResend, and feedback", async () => {
    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockImplementation(() =>
        Promise.resolve(
          makeSseResponse([
            'event: sources\ndata: {"sources":[]}\n\n',
            'event: token\ndata: {"token":"First answer"}\n\n',
            'event: done\ndata: {"grounded":false}\n\n',
          ])
        )
      );

    const { result } = renderHook(() => useChatStream());

    await act(async () => {
      await result.current.sendMessage("Initial question", {
        documentIds: ["doc-1"],
        mode: "strict",
        detailLevel: "concise",
      });
    });

    const firstBody = JSON.parse(String(fetchSpy.mock.calls[0][1]?.body));
    expect(firstBody.document_ids).toEqual(["doc-1"]);
    expect(firstBody.mode).toBe("strict");
    expect(firstBody.detail_level).toBe("concise");

    const assistantId = result.current.messages[1].id;
    act(() => {
      result.current.setFeedback(assistantId, "up");
    });
    expect(result.current.messages[1].feedback).toBe("up");

    fetchSpy.mockImplementationOnce(() =>
      Promise.resolve(
        makeSseResponse([
          'event: sources\ndata: {"sources":[]}\n\n',
          'event: token\ndata: {"token":"Regenerated answer"}\n\n',
          'event: done\ndata: {"grounded":false}\n\n',
        ])
      )
    );
    await act(async () => {
      await result.current.regenerateLast();
    });
    expect(result.current.messages).toHaveLength(2);
    expect(result.current.messages[1].content).toBe("Regenerated answer");

    const userId = result.current.messages[0].id;
    fetchSpy.mockImplementationOnce(() =>
      Promise.resolve(
        makeSseResponse([
          'event: sources\ndata: {"sources":[]}\n\n',
          'event: token\ndata: {"token":"Edited answer"}\n\n',
          'event: done\ndata: {"grounded":false}\n\n',
        ])
      )
    );
    await act(async () => {
      await result.current.editAndResend(userId, "Updated question");
    });
    expect(result.current.messages[0].content).toBe("Updated question");
    expect(result.current.messages[1].content).toBe("Edited answer");
  });
});
