import { useState } from "react";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { MessageBubble } from "../components/MessageBubble";
import { SourcePanel } from "../components/SourcePanel";
import type { ChatMessage, SourcePassage } from "../types";

const SAMPLE_SOURCES: SourcePassage[] = [
  {
    index: 1,
    document_id: "doc-1",
    filename: "security-handbook.pdf",
    page: 4,
    chunk_index: 2,
    score: 0.87,
    text: "All production deployments require hardware MFA verification.",
  },
];

const SAMPLE_MESSAGE: ChatMessage = {
  id: "msg-1",
  role: "assistant",
  content: "Production deployments require hardware MFA [1].",
  sources: SAMPLE_SOURCES,
};

function CitationHarness() {
  const [selected, setSelected] = useState<SourcePassage | null>(null);
  return (
    <div>
      <MessageBubble
        message={SAMPLE_MESSAGE}
        activeSource={selected}
        onSelectSource={(src) => setSelected(src)}
      />
      <SourcePanel
        source={selected}
        sources={SAMPLE_SOURCES}
        onSelectSource={(src) => setSelected(src)}
        onClose={() => setSelected(null)}
      />
    </div>
  );
}

describe("CitationChip and SourcePanel", () => {
  it("opens the source panel with passage metadata when citation chip is clicked", async () => {
    const user = userEvent.setup();
    render(<CitationHarness />);

    const chip = screen.getByRole("button", {
      name: /View source 1: security-handbook\.pdf, page 4/i,
    });
    await user.click(chip);

    const panel = screen.getByRole("region", { name: /Source passage details/i });
    expect(panel).toBeInTheDocument();
    expect(within(panel).getByText("security-handbook.pdf")).toBeInTheDocument();
    expect(within(panel).getByText("Page 4")).toBeInTheDocument();
    expect(within(panel).getByText("87% match")).toBeInTheDocument();
    expect(
      within(panel).getByText("All production deployments require hardware MFA verification.")
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Close source panel/i }));
    expect(
      screen.queryByRole("region", { name: /Source passage details/i })
    ).not.toBeInTheDocument();
  });
});
