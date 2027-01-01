import { cleanup, fireEvent, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { formatCardCode } from "@/modules/customer-portal/card-code";
import type { CardScanResult } from "@/modules/customer-portal/types";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { json, renderWithApi } from "@/test/api-harness";
import { CustomerLookupPanel } from "./customer-lookup";

const CODE = formatCardCode("0f8fad5b-d9cb-469f-a165-70867728950e", "a".repeat(32));
const card: CardScanResult = {
  membershipId: "membership", customerName: "Sample Member", customerNumber: "C-1", productCode: "B1", vipNumber: "SAMPLE", validUntil: "2030-01-01",
  weekdayPoints: 4, weekendPoints: 2, totalPoints: 6, notice: null, discountPercent: 15,
};

afterEach(() => { cleanup(); vi.unstubAllGlobals(); });

/** The panel starts over for each person, so wait until the session has answered, as the admin shell does. */
const SignedIn = ({ id }: { id: string }) => (useDevIdentity().identity.id === id ? <CustomerLookupPanel /> : null);

function open(identity: string, answer: () => Response = () => json(card)) {
  const calls: { path: string; search: string; body: unknown }[] = [];
  renderWithApi(<SignedIn id={identity} />, identity, (url, init) => {
    calls.push({ path: url.pathname, search: url.search, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.pathname === "/api/v1/memberships/scan") return answer();
    // Counter staff may not read the whole Stay Points list.
    if (url.pathname === "/api/v1/stay-points") return json({ error: { code: "forbidden", message: "Not allowed." } }, 403);
    if (url.pathname === "/api/v1/stay-points/venues") return json({ items: [{ id: "venue", name: "Hot Spring Resort", type: "accommodation" }] });
    if (url.pathname === "/api/v1/stay-points/act") return json({ item: {} });
  });
  return { calls, scans: () => calls.filter((call) => call.path === "/api/v1/memberships/scan") };
}
const box = () => screen.findByRole("searchbox", { name: "Find customer" });

describe("Customer Search with a card QR code", () => {
  it("checks a code typed by a hand scanner once, clears the box and never searches it as a name", async () => {
    const user = userEvent.setup();
    const { calls, scans } = open("dev-super-admin");
    const input = await box();
    await user.type(input, `${CODE}{Enter}`);
    expect(await screen.findByText("Sample Member")).toBeInTheDocument();
    expect(input).toHaveValue("");
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(scans().map((call) => call.body)).toEqual([{ code: CODE }]);
    expect(calls.some((call) => /AFH1/i.test(call.search))).toBe(false);
  });

  it("finds the code when the box already holds a name", async () => {
    const { scans } = open("dev-super-admin");
    fireEvent.change(await box(), { target: { value: `Maria${CODE}` } });
    expect(await screen.findByText("Sample Member")).toBeInTheDocument();
    expect(scans()).toHaveLength(1);
  });

  it("says what to do with the code printed on the card, and never searches it as a name", async () => {
    const { calls } = open("dev-gsd");
    fireEvent.change(await box(), { target: { value: `MariaAFVIP-${"0a1b".repeat(8)}` } });
    expect(await screen.findByText("This is the printed card. Ask for the QR in the member's app, or search the VIP Number.")).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(calls.some((call) => /lookup|scan/.test(call.path))).toBe(false);
  });

  it("does not search or scan an unfinished code", async () => {
    const { calls } = open("dev-super-admin");
    fireEvent.change(await box(), { target: { value: CODE.slice(0, 20) } });
    expect(await screen.findByText(/Reading the card code/)).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(calls.some((call) => /lookup|scan/.test(call.path))).toBe(false);
  });

  it.each(["dev-super-admin", "dev-gsd"])("lets %s earn points for the scanned card with its code", async (identity) => {
    const user = userEvent.setup();
    const { calls } = open(identity);
    fireEvent.change(await box(), { target: { value: CODE } });
    expect(await screen.findByText("Check the member's valid ID")).toBeInTheDocument();
    expect(screen.getByText("15%")).toBeInTheDocument();
    await user.click(await screen.findByRole("button", { name: "Earn Points" }));

    const dialog = within(await screen.findByRole("dialog", { name: "Earn Points" }));
    await user.type(dialog.getByLabelText(/Total Bill Amount/i), "1000");
    await user.type(dialog.getByLabelText(/Amount Not Eligible/i), "100");
    const guide = within(dialog.getByRole("region", { name: "Price guide" }));
    expect(guide.getByText("VIP discount (15%)").parentElement).toHaveTextContent("135.00");
    expect(guide.getByText("Member pays").parentElement).toHaveTextContent("865.00");
    expect(guide.getByText("Counts toward points").parentElement).toHaveTextContent("900.00");
    expect(guide.getByText(/cashier's bill is final/)).toBeInTheDocument();

    await user.click(dialog.getByRole("combobox", { name: /AFhomes Direct Operation/i }));
    await user.click(await screen.findByRole("option", { name: /Hot Spring Resort/ }));
    await user.click(dialog.getByRole("button", { name: "Save" }));
    expect(await dialog.findByRole("alert")).toHaveTextContent("Write a short note");
    await user.type(dialog.getByLabelText(/Notes/), "Lunch");
    await user.click(dialog.getByRole("button", { name: "Save" }));

    await waitFor(() => expect(calls.find((call) => call.path === "/api/v1/stay-points/act")?.body).toMatchObject({
      action: "enter", membershipId: "membership", venueId: "venue", grossCentavos: 100_000, excludedCentavos: 10_000, holder: "primary", scannedCode: CODE, description: "Lunch",
    }));
    expect(calls.some((call) => call.path === "/api/v1/stay-points")).toBe(false);
  });

  it.each([["hold", "This card has a payment hold"], ["suspended", "This card is suspended"], ["expired", "This card has expired"]] as const)("warns about a card with %s and offers no points", async (notice, title) => {
    open("dev-super-admin", () => json({ ...card, notice }));
    fireEvent.change(await box(), { target: { value: CODE } });
    expect(await screen.findByRole("alert")).toHaveTextContent(title);
    expect(screen.queryByText("Active membership")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Earn Points" })).not.toBeInTheDocument();
  });

  it("shows why an old code does not work, and a new search takes over", async () => {
    open("dev-super-admin", () => json({ error: { code: "card_code_old", message: "This QR code no longer works." } }, 409));
    const input = await box();
    fireEvent.change(input, { target: { value: CODE } });
    expect(await screen.findByRole("alert")).toHaveTextContent("This QR code no longer works.");
    fireEvent.change(input, { target: { value: "Ma" } });
    await waitFor(() => expect(screen.queryByRole("alert")).not.toBeInTheDocument());
  });

  it("opens the camera dialog from the button", async () => {
    open("dev-gsd");
    await userEvent.click(await screen.findByRole("button", { name: "Scan Card QR" }));
    expect(await screen.findByRole("dialog", { name: "Scan Card QR" })).toBeInTheDocument();
  });
});
