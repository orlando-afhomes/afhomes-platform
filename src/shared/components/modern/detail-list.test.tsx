import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DetailList, DetailRow, InfoNote, LABEL_COLON } from "./detail-list";

afterEach(cleanup);

describe("DetailRow", () => {
  it("keeps the label text as given and adds the colon through the label's class", () => {
    render(
      <DetailList>
        <DetailRow term="Status">Active</DetailRow>
      </DetailList>,
    );
    const label = screen.getByText("Status");
    expect(label.tagName).toBe("DT");
    expect(label.className).toContain(LABEL_COLON);
    expect(LABEL_COLON).toContain("after:content-[':']");
  });
});

describe("InfoNote", () => {
  it("is a note with its title and text, in the info tone by default", () => {
    render(<InfoNote title="Heads up">Details here.</InfoNote>);
    const note = screen.getByRole("note");
    expect(note).toHaveTextContent("Heads up");
    expect(note).toHaveTextContent("Details here.");
    expect(note.className).toContain("bg-info");
  });

  it("uses the warning color for a hold", () => {
    render(<InfoNote tone="warning" title="On hold">Waiting for payment.</InfoNote>);
    expect(screen.getByRole("note").className).toContain("bg-warning");
  });
});
