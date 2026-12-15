import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { Composer } from "../components/Composer";
import { MessageBubble } from "../components/MessageBubble";
import { formatConversationMarkdown } from "../hooks/useConversations";
import type { ChatMessage, DocumentMetadata } from "../types";

const SAMPLE_DOC: DocumentMetadata = {
  id: "doc-1",
  filename: "guide.pdf",
  size_bytes: 2048,
  content_type: "application/pdf",
  content_hash: "abc",
  page_count: 2,
  chunk_count: 3,
  created_at: "2026-12-15T10:00:00Z",
};

describe("Enhanced UI controls and message actions", () => {
  it("allows switching answer mode, detail level, and clearing scoped docs in Composer", async () => {
    const user = userEvent.setup();
    const onChangeMode = vi.fn();
    const onChangeDetail = vi.fn();
    const onClearScope = vi.fn();

    render(
      <Composer
        hasDocuments={true}
        isStreaming={false}
        isOffline={false}
        answerMode="hybrid"
        detailLevel="detailed"
        scopedDocuments={[SAMPLE_DOC]}
        onChangeAnswerMode={onChangeMode}
        onChangeDetailLevel={onChangeDetail}
        onClearScope={onClearScope}
        onSend={vi.fn()}
        onStop={vi.fn()}
      />
    );

    await user.click(screen.getByRole("button", { name: "Docs only" }));
    expect(onChangeMode).toHaveBeenCalledWith("strict");

    await user.click(screen.getByRole("button", { name: "Concise" }));
    expect(onChangeDetail).toHaveBeenCalledWith("concise");

    expect(screen.getByText("guide.pdf")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Clear document scope" }));
    expect(onClearScope).toHaveBeenCalled();
  });

  it("renders regenerate, feedback, and user edit actions on MessageBubble", async () => {
    const user = userEvent.setup();
    const onRegenerate = vi.fn();
    const onEdit = vi.fn();
    const onFeedback = vi.fn();

    const userMsg: ChatMessage = {
      id: "u1",
      role: "user",
      content: "Original question",
      sources: [],
    };
    const assistantMsg: ChatMessage = {
      id: "a1",
      role: "assistant",
      content: "Grounded reply.",
      sources: [],
    };

    render(
      <div>
        <MessageBubble
          message={userMsg}
          activeSource={null}
          onSelectSource={vi.fn()}
          onEditMessage={onEdit}
        />
        <MessageBubble
          message={assistantMsg}
          activeSource={null}
          onSelectSource={vi.fn()}
          isLatestAssistant={true}
          onRegenerate={onRegenerate}
          onFeedback={onFeedback}
        />
      </div>
    );

    await user.click(screen.getByRole("button", { name: "Regenerate answer" }));
    expect(onRegenerate).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Mark answer helpful" }));
    expect(onFeedback).toHaveBeenCalledWith("a1", "up");

    await user.click(screen.getByRole("button", { name: "Edit and resend message" }));
    const editor = screen.getByRole("textbox", { name: "Edit your message" });
    await user.clear(editor);
    await user.type(editor, "Refined question");
    await user.click(screen.getByRole("button", { name: "Resend" }));
    expect(onEdit).toHaveBeenCalledWith("u1", "Refined question");
  });

  it("formats conversation messages and sources cleanly for Markdown export", () => {
    const md = formatConversationMarkdown("Orbit Review", [
      { id: "1", role: "user", content: "What is the SLA?", sources: [] },
      {
        id: "2",
        role: "assistant",
        content: "Uptime is 99.9% [1].",
        sources: [
          {
            index: 1,
            document_id: "doc-1",
            filename: "guide.pdf",
            page: 2,
            chunk_index: 0,
            score: 0.88,
            text: "99.9% SLA.",
          },
        ],
      },
    ]);

    expect(md).toContain("# Orbit Review");
    expect(md).toContain("## Question");
    expect(md).toContain("## Answer");
    expect(md).toContain("**[1]** guide.pdf (Page 2) — 88% match");
  });
});
