import { useState } from "react";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expect, it } from "vitest";
import { FilePicker } from "./file-picker";

it("replaces, removes and reselects a staged attachment", async () => {
  function Form() {
    const [file, setFile] = useState<File | null>(null);
    return <FilePicker label="Receipt" fileName={file?.name} onSelect={setFile} onClear={() => setFile(null)} />;
  }
  const user = userEvent.setup();
  render(<Form />);
  const input = screen.getByLabelText("Receipt", { selector: "input" });
  const first = new File(["a"], "first.pdf");
  const second = new File(["b"], "second.pdf");
  await user.upload(input, first);
  expect(screen.getByText(first.name)).toBeVisible();
  expect(screen.getByRole("button", { name: "Change file" })).toBeEnabled();
  await user.upload(input, second);
  expect(screen.queryByText(first.name)).not.toBeInTheDocument();
  expect(screen.getByText(second.name)).toBeVisible();
  await user.click(screen.getByRole("button", { name: "Remove file" }));
  expect(screen.queryByText(second.name)).not.toBeInTheDocument();
  await user.upload(input, second);
  expect(screen.getByText(second.name)).toBeVisible();
});

it("renders the panel variant with a selected-file placeholder and upload hint", async () => {
  function Form() {
    const [file, setFile] = useState<File | null>(null);
    return <FilePicker variant="panel" label="Signed Agreement PDF" fileName={file?.name} hint="PDF only · Up to 10 MB" onSelect={setFile} onClear={() => setFile(null)} />;
  }
  const user = userEvent.setup();
  render(<Form />);
  expect(screen.getByText("No File Selected")).toBeVisible();
  expect(screen.getByText("PDF only · Up to 10 MB")).toBeVisible();
  await user.upload(screen.getByLabelText("Signed Agreement PDF", { selector: "input" }), new File(["%PDF"], "agreement.pdf", { type: "application/pdf" }));
  expect(screen.getByText("agreement.pdf")).toBeVisible();
});
