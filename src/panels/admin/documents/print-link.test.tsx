import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getGrantedOperations } from "@/modules/identity/permissions";
import { ApiWrapper, identityById, json, sessionBody } from "@/test/api-harness";
import { ApplicationReprint, VipPrintControl } from "./print-controls";

const identity = {
  ...identityById("dev-clerk"),
  staffId: "staff-1",
  customRoles: [{ id: "a".repeat(32), status: "active", grants: ["op:vip-documents.print"] }],
};
const draft = { customer: { displayName: "Test Sampleton" }, tierCode: "B1", priceCentavos: 7_200_000, schemeLabel: "Spot Cash", customerId: "c1" };

function renderPrint(ui: React.ReactNode, answer: (url: URL, init: RequestInit) => Response) {
  vi.stubGlobal("URL", Object.assign(class extends URL {}, { createObjectURL: () => "blob:pdf", revokeObjectURL: () => undefined }));
  vi.stubGlobal("fetch", async (input: string, init: RequestInit = {}) => {
    const url = new URL(input, "http://localhost");
    if (url.pathname === "/api/v1/session") return json({ ...sessionBody("dev-clerk"), identity, operations: [...getGrantedOperations(identity)] });
    return answer(url, init);
  });
  return render(<ApiWrapper>{ui}</ApiWrapper>);
}

function pdf() {
  return new Response("%PDF-test", { headers: { "Content-Type": "application/pdf", "X-Document-Revision": "V2%20%E2%80%94%20December", "X-Document-Label": "application" } });
}

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("application PDF requests", () => {
  it("reprints the saved application for the selected purchase by ID only", async () => {
    renderPrint(<ApplicationReprint customerId="c1" contractId="purchase-2" />, (url, init) =>
      url.pathname === "/api/v1/vip-documents/c1" && url.searchParams.get("kind") === "application" && url.searchParams.get("contractId") === "purchase-2" && init.method === "GET" && init.body === undefined ? pdf() : json({}, 404));
    fireEvent.click(await screen.findByRole("button", { name: "Print Application" }));
    expect(await screen.findByTitle("Print Application preview")).toBeTruthy();
    expect(screen.getByText(/V2 — December/)).toBeTruthy();
  });

  it("previews unsaved changes by POST with the saved customer's ID for scope checking", async () => {
    renderPrint(<VipPrintControl title="Print Application Form" source={{ kind: "draft", draft }} />, (url, init) =>
      url.pathname === "/api/v1/vip-documents/draft" && init.method === "POST" && new Headers(init.headers).get("Content-Type") === "application/json" && init.body === JSON.stringify(draft) ? pdf() : json({}, 404));
    fireEvent.click(await screen.findByRole("button", { name: "Print Application Form" }));
    expect(await screen.findByTitle("Print Application Form preview")).toBeTruthy();
  });
});
