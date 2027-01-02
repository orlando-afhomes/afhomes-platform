import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { portalTranslate } from "@/modules/customer-portal/text";
import type { PortalClaim, PortalLanguage, PortalOverview } from "@/modules/customer-portal/types";
import type { ViewProps } from "./member-screen";
import { receiptScale } from "./receipt-photo";
import { sampleOverview } from "./sample.fixture";
import { BuyView } from "./views/buy-view";
import { ClaimView } from "./views/claim-view";
import { ReceiptView } from "./views/receipt-view";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }), redirect: vi.fn() }));
vi.mock("@/server/auth/portal-session", () => ({ currentPortalSession: vi.fn() }));
vi.mock("@/server/services/portal-view", () => ({ loadPortalOverview: vi.fn() }));

const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const refuse = (status: number, code: string) => answer(status, { error: { code, message: "The server's own words" } });
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const sent = (call = 0) => ({ url: fetchMock.mock.calls[call][0], body: JSON.parse(String(fetchMock.mock.calls[call][1].body)) as unknown });

beforeEach(() => {
  fetchMock.mockReset();
  refresh.mockReset();
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

type View = (props: ViewProps) => React.ReactNode;
const Receipt: View = (props) => <ReceiptView {...props} places={[{ id: "v1", name: "ALM Japanese Restaurant" }, { id: "v2", name: "Hotel Spa" }]} dates={{ from: "2027-03-15", to: "2027-06-01" }} />;
const page = (View: View, overview: PortalOverview, language: PortalLanguage = "en") => <View overview={overview} t={portalTranslate(language)} language={language} size="normal" now={new Date("2027-06-01T01:00:00Z")} />;
const year2 = (change: Partial<PortalOverview["gifts"][number]>) => sampleOverview({ gifts: sampleOverview().gifts.map((gift) => (gift.year === 2 ? { ...gift, ...change } : gift)) });

describe("what will I pay", () => {
  const type = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
  const result = (container: HTMLElement) => container.querySelector(".member-buy__result");
  const goal = (container: HTMLElement) => container.querySelector(".member-buy__goal")!.textContent;

  it("takes the member's own discount off, leaves taxes and sale items alone and counts the full price", () => {
    const { container } = render(page(BuyView, sampleOverview()));
    expect(screen.getByLabelText("Total bill, before discount")).toHaveAttribute("inputmode", "decimal");
    expect(container.querySelector(".member-buy details")).not.toHaveAttribute("open");
    type("Total bill, before discount", "₱ 10,000");
    expect(result(container)).toHaveTextContent("Your 25% discount−₱2,500You pay₱7,500Counts toward your points₱10,000");
    type("Taxes, service charge and tips", "1000");
    type("Items already on sale", "2,000.00");
    expect(result(container)).toHaveTextContent("−₱1,750You pay₱8,250Counts toward your points₱9,000");
    expect(container).toHaveTextContent("The cashier's bill is final.");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says what the bill does for this year's goal", () => {
    const { container } = render(page(BuyView, sampleOverview()));
    expect(goal(container)).toBe("You need ₱24,499.50 more this year to get 25,000 points. This includes the bills we are still checking.");
    type("Total bill, before discount", "4,499.50");
    expect(goal(container)).toContain("After this bill, you need ₱20,000 more this year to get 25,000 points.");
    type("Total bill, before discount", "24,499.50");
    expect(goal(container)).toContain("Once we approve it, this bill is enough for this year's 25,000 points.");
  });

  it.each([
    [year2({ pendingCentavos: 3_000_000 }), "You have spent enough. We are checking your bills."],
    [year2({ goalNeeded: false, approvedCentavos: 5_000_000 }), "You need no more spending for this year's points."],
    [sampleOverview({ currentYear: null }), "No gift year is running today, so this bill does not count toward points."],
  ])("asks for no more spending when it would change nothing (%#)", (overview, words) => {
    const { container } = render(page(BuyView, overview));
    type("Total bill, before discount", "1000");
    expect(goal(container)).toContain(words);
    expect(container.querySelector(".member-buy__goal")).not.toHaveTextContent(/you need ₱/i);
    if (overview.currentYear === null) expect(result(container)).not.toHaveTextContent("Counts toward");
  });

  it("names a wrong amount only after the member leaves the field, and shows no result for it", () => {
    const { container } = render(page(BuyView, sampleOverview()));
    const total = screen.getByLabelText("Total bill, before discount");
    fireEvent.focus(total);
    type("Total bill, before discount", "abc");
    expect(screen.queryByRole("alert")).toBeNull();
    fireEvent.blur(total);
    expect(total).toHaveAccessibleDescription(/Please type an amount/);
    expect(result(container)).toHaveTextContent("You pay₱0");
    type("Total bill, before discount", "1000");
    fireEvent.blur(total);
    expect(total).toHaveValue("1,000");
    type("Taxes, service charge and tips", "1500");
    expect(screen.getByLabelText("Taxes, service charge and tips")).toHaveAccessibleDescription(/more than the rest of the bill/);
    // The fold cannot hide the reason why nothing is worked out.
    const fold = document.querySelector("details")!;
    expect(fold).toHaveAttribute("open");
    fold.open = false;
    fireEvent(fold, new Event("toggle"));
    expect(fold).toHaveAttribute("open");
    expect(result(container)).toHaveTextContent("You pay₱0");
  });

  it("tells a screen reader the result once, after the typing stops", () => {
    vi.useFakeTimers();
    render(page(BuyView, sampleOverview()));
    for (const value of ["1", "10", "100"]) {
      type("Total bill, before discount", value);
      act(() => { vi.advanceTimersByTime(300); });
      expect(screen.getByRole("status")).toBeEmptyDOMElement();
    }
    act(() => { vi.advanceTimersByTime(900); });
    expect(screen.getByRole("status")).toHaveTextContent("Your discount is ₱25. You pay ₱75.");
  });

  it("uses words instead of a form without a discount or with a stopped card", () => {
    const base = sampleOverview();
    const { container } = render(page(BuyView, { ...base, member: { ...base.member, discountPercent: null } }));
    expect(container).toHaveTextContent("Please call us about your discount");
    expect(screen.queryByRole("textbox")).toBeNull();
    cleanup();
    render(page(BuyView, sampleOverview({ notice: "hold", cardCode: null })));
    expect(screen.getByText("Please call us before you use your card.")).toBeInTheDocument();
    expect(screen.queryByRole("textbox")).toBeNull();
  });

  it("speaks Filipino", () => {
    const { container } = render(page(BuyView, sampleOverview(), "fil"));
    type("Kabuuang bill, bago ang discount", "1000");
    expect(result(container)).toHaveTextContent("Ang 25% discount ninyo−₱250Babayaran ninyo₱750Bilang para sa points ninyo₱1,000");
    expect(goal(container)).toContain("Pagkatapos ng bill na ito, ₱23,499.50 na lang ngayong taon");
  });
});

describe("claiming points", () => {
  const claim: PortalClaim = { weekday: 8000, weekend: 2000, total: 10000, years: [1], auto: false };
  const nothing: PortalClaim = { weekday: 0, weekend: 0, total: 0, years: [], auto: false };

  it("claims once, even for two quick taps, and celebrates on the same page while the rest refreshes", async () => {
    fetchMock.mockResolvedValue(answer(200, claim));
    const { rerender, container } = render(page(ClaimView, sampleOverview({ claim })));
    expect(container).toHaveTextContent("10,000 points");
    expect(container).toHaveTextContent("This is your gift for year 1. You will not lose them if you claim later, as long as your card is still valid. Our staff can already use them for you.");
    const button = screen.getByRole("button", { name: "Claim now" });
    fireEvent.click(button);
    fireEvent.click(button);
    const title = await screen.findByRole("heading", { name: "They are yours, Rosa!" });
    await waitFor(() => expect(title).toHaveFocus());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual({ url: "/api/v1/portal/claim", body: {} });
    expect(refresh).toHaveBeenCalledTimes(1);
    // The refreshed page has nothing left to claim; the celebration stays.
    rerender(page(ClaimView, sampleOverview({ claim: nothing })));
    expect(screen.getByRole("heading", { name: "They are yours, Rosa!" })).toBeInTheDocument();
    expect(container.querySelector(".member-party .tw\\:sr-only")).toHaveTextContent("10,000");
    expect(screen.getByRole("link", { name: "My points" })).toHaveAttribute("href", "/customer/points");
    expect(container.querySelectorAll("h1")).toHaveLength(1);
    await waitFor(() => expect(container.querySelector(".member-party strong")).toHaveTextContent("10,000"), { timeout: 4000 });
  });

  it("shows the number at once when the phone asks for less motion", async () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    fetchMock.mockResolvedValue(answer(200, claim));
    const { container } = render(page(ClaimView, sampleOverview({ claim })));
    fireEvent.click(screen.getByRole("button", { name: "Claim now" }));
    await screen.findByRole("heading", { name: "They are yours, Rosa!" });
    expect(container.querySelector(".member-party strong")).toHaveTextContent("10,000");
  });

  it("names every gift year", () => {
    expect(render(page(ClaimView, sampleOverview({ claim: { ...claim, years: [1, 2] } }))).container).toHaveTextContent("These are your gifts for years 1, 2.");
  });

  it.each([
    [() => Promise.reject(new TypeError("network")), "There is no internet connection."],
    [() => Promise.resolve(refuse(409, "card_stopped")), "Please call us before you use your card."],
    [() => Promise.resolve(refuse(409, "retry")), "Something went wrong on our side."],
    [() => Promise.resolve(refuse(401, "unauthenticated")), "You were signed out."],
  ])("explains a failed claim and lets the member try again (%#)", async (reply, words) => {
    fetchMock.mockImplementation(reply);
    render(page(ClaimView, sampleOverview({ claim })));
    fireEvent.click(screen.getByRole("button", { name: "Claim now" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(words);
    expect(screen.getByRole("button", { name: "Claim now" })).toBeEnabled();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("turns claiming by itself on and off", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValueOnce(answer(200, { ...nothing, auto: true })).mockResolvedValueOnce(answer(200, nothing));
    const { container } = render(page(ClaimView, sampleOverview()));
    expect(container).toHaveTextContent("You have claimed everything. Well done!");
    const toggle = screen.getByRole("switch", { name: "Claim my points as soon as they arrive" });
    expect(toggle).not.toBeChecked();
    // The words beside it work too.
    await user.click(screen.getByText("Claim my points as soon as they arrive"));
    await waitFor(() => expect(toggle).toBeChecked());
    expect(sent().body).toEqual({ auto: true });
    expect(screen.getByRole("status")).toHaveTextContent("Saved.");
    await user.click(toggle);
    await waitFor(() => expect(toggle).not.toBeChecked());
    expect(sent(1).body).toEqual({ auto: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("celebrates too when the switch claims what already waits", async () => {
    fetchMock.mockResolvedValue(answer(200, { ...claim, auto: true }));
    render(page(ClaimView, sampleOverview({ claim })));
    fireEvent.click(screen.getByRole("switch"));
    expect(await screen.findByRole("heading", { name: "They are yours, Rosa!" })).toBeInTheDocument();
    expect(screen.getByRole("switch")).toBeChecked();
  });

  it("has friendly words when nothing waits, and no button for a stopped card", () => {
    const { points } = sampleOverview();
    const { container } = render(page(ClaimView, sampleOverview({ points: { ...points, state: "waiting", weekday: 0, weekend: 0, total: 0 } }), "fil"));
    expect(container).toHaveTextContent("Wala pang makukuha");
    expect(container.querySelector(".member-gift")).not.toBeNull();
    expect(screen.queryByRole("button", { name: "Kunin na" })).toBeNull();
    cleanup();
    render(page(ClaimView, sampleOverview({ notice: "hold", cardCode: null })));
    expect(screen.queryByRole("button")).toBeNull();
    expect(screen.queryByRole("switch")).toBeNull();
  });
});

describe("sending a receipt", () => {
  const fill = (values: Record<string, string>) => { for (const [label, value] of Object.entries(values)) fireEvent.change(screen.getByLabelText(label), { target: { value } }); };
  const good = { "Where did you pay?": "v1", "Date on the receipt": "2027-05-20", "Amount before discount": "₱1,250.50", "Receipt number": "or  20177" };
  const send = () => fireEvent.click(screen.getByRole("button", { name: "Send a receipt" }));

  it("sends the four things once, even for two quick taps, and thanks the member", async () => {
    fetchMock.mockResolvedValue(answer(200, { id: "r1" }));
    render(page(Receipt, sampleOverview()));
    expect(screen.getByLabelText("Date on the receipt")).toHaveAttribute("min", "2027-03-15");
    expect(screen.getByLabelText("Date on the receipt")).toHaveAttribute("max", "2027-06-01");
    expect(screen.getByText("Please keep the paper receipt.")).toBeInTheDocument();
    fill(good);
    send();
    send();
    const title = await screen.findByRole("heading", { name: "Thank you. We are checking your receipt." });
    // The focus moves just after the heading appears.
    await waitFor(() => expect(title).toHaveFocus());
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(sent()).toEqual({ url: "/api/v1/portal/receipts", body: { venueId: "v1", date: "2027-05-20", grossCentavos: 125_050, receiptNumber: "OR 20177" } });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("link", { name: "See all my purchases" })).toHaveAttribute("href", "/customer/purchases");
    fireEvent.click(screen.getByRole("button", { name: "Send another receipt" }));
    expect(screen.getByLabelText("Receipt number")).toHaveValue("");
    expect(screen.getByLabelText("Where did you pay?")).toHaveFocus();
  });

  /** jsdom cannot open pictures, so the phone's part is played here. */
  async function addPhoto() {
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:shot", revokeObjectURL: () => undefined }));
    vi.stubGlobal("Image", class { naturalWidth = 3000; naturalHeight = 4000; src = ""; decode = async () => undefined; });
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage: vi.fn() } as never);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (done) { done(new Blob(["photo"], { type: "image/jpeg" })); });
    fireEvent.change(screen.getByLabelText("Add a photo", { selector: "input" }), { target: { files: [new File(["x"], "r.jpg", { type: "image/jpeg" })] } });
    expect(await screen.findByRole("img", { name: "The photo you will send" })).toHaveAttribute("src", "blob:shot");
  }

  it("sends the photo after the receipt", async () => {
    fetchMock.mockImplementation(async () => answer(200, { id: "r1" }));
    render(page(Receipt, sampleOverview()));
    fill(good);
    await addPhoto();
    send();
    await screen.findByRole("heading", { name: "Thank you. We are checking your receipt." });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api/v1/portal/receipts", "/api/v1/portal/receipts/r1/photo"]);
    expect(fetchMock.mock.calls[1][1].body).toBeInstanceOf(Blob);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("fills the button only as the receipt and then its photo arrive", async () => {
    const replies: ((reply: Response) => void)[] = [];
    fetchMock.mockImplementation(() => new Promise((resolve) => replies.push(resolve)));
    const { container } = render(page(Receipt, sampleOverview()));
    fill(good);
    await addPhoto();
    send();
    const button = container.querySelector<HTMLElement>(".member-send")!;
    const filled = () => button.style.getPropertyValue("--member-sent");
    await waitFor(() => expect(replies).toHaveLength(1));
    expect(filled()).toBe("0");
    replies[0](answer(200, { id: "r1" }));
    await waitFor(() => expect(filled()).toBe("0.5"));
    await waitFor(() => expect(replies).toHaveLength(2));
    expect(button.querySelector(".lucide-check")).toBeNull();
    replies[1](answer(200, { ok: true }));
    await waitFor(() => expect(filled()).toBe("1"));
    expect(button.querySelector(".lucide-check")).not.toBeNull();
    // A tap on the finished button sends nothing more.
    fireEvent.click(button);
    await screen.findByRole("heading", { name: "Thank you. We are checking your receipt." });
    expect(replies).toHaveLength(2);
  });

  it("never calls the receipt lost when only its photo failed, and sends the photo again", async () => {
    fetchMock.mockResolvedValueOnce(answer(200, { id: "r1" })).mockResolvedValueOnce(refuse(500, "internal")).mockResolvedValueOnce(answer(200, { ok: true }));
    render(page(Receipt, sampleOverview()));
    fill(good);
    await addPhoto();
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("Your receipt arrived, but the photo did not.");
    expect(screen.getByRole("heading", { name: "Thank you. We are checking your receipt." })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Send the photo again" }));
    expect(await screen.findByText("Your photo arrived too.")).toBeInTheDocument();
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api/v1/portal/receipts", "/api/v1/portal/receipts/r1/photo", "/api/v1/portal/receipts/r1/photo"]);
  });

  it("sends only the photo when the first answer was lost and the receipt is already there", async () => {
    fetchMock.mockResolvedValueOnce(answer(409, { error: { code: "receipt_exists", fields: { receiptId: "r9" } } })).mockResolvedValueOnce(answer(200, { ok: true }));
    render(page(Receipt, sampleOverview()));
    fill(good);
    await addPhoto();
    send();
    await screen.findByRole("heading", { name: "Thank you. We are checking your receipt." });
    expect(fetchMock.mock.calls.map(([url]) => url)).toEqual(["/api/v1/portal/receipts", "/api/v1/portal/receipts/r9/photo"]);
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("does not send the receipt while its photo is still being made ready", async () => {
    fetchMock.mockImplementation(async () => answer(200, { id: "r1" }));
    render(page(Receipt, sampleOverview()));
    fill(good);
    await addPhoto();
    let finish = () => undefined as void;
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation(function (done) { finish = () => done(new Blob(["second"], { type: "image/jpeg" })); });
    fireEvent.change(screen.getByLabelText("Add a photo", { selector: "input" }), { target: { files: [new File(["y"], "s.jpg", { type: "image/jpeg" })] } });
    await waitFor(() => expect(HTMLCanvasElement.prototype.toBlob).toHaveBeenCalled());
    fireEvent.submit(document.querySelector("form")!);
    expect(fetchMock).not.toHaveBeenCalled();
    await act(async () => finish());
    send();
    await screen.findByRole("heading", { name: "Thank you. We are checking your receipt." });
    expect(await (fetchMock.mock.calls[1][1].body as Blob).text()).toBe("second");
  });

  it("keeps the photo when the receipt itself was refused, lets the member remove it, and explains a wrong file", async () => {
    fetchMock.mockResolvedValue(refuse(409, "receipt_exists"));
    render(page(Receipt, sampleOverview()));
    fill(good);
    await addPhoto();
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent("We already have this receipt.");
    expect(fetchMock).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button", { name: "Remove the photo" }));
    expect(screen.queryByRole("img", { name: "The photo you will send" })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText("Add a photo", { selector: "input" }), { target: { files: [new File(["x"], "r.pdf", { type: "application/pdf" })] } });
    expect(await screen.findByText("Please choose a picture: JPG, PNG or WebP.")).toBeInTheDocument();
  });

  it("keeps a receipt photo inside the server's limits and never makes it larger", () => {
    for (const [width, height] of [[3000, 4000], [1000, 9000], [4000, 4000]]) {
      const scale = receiptScale(width, height);
      expect(Math.round(width * scale) * Math.round(height * scale)).toBeLessThan(4_000_000);
      expect(Math.max(width, height) * scale).toBeLessThanOrEqual(3000.001);
    }
    expect(receiptScale(600, 900)).toBeGreaterThan(1);
  });

  it("names each problem next to its field and sends nothing", () => {
    render(page(Receipt, sampleOverview()));
    send();
    expect(screen.getByLabelText("Where did you pay?")).toHaveAccessibleDescription(/choose the place/);
    expect(screen.getByLabelText("Where did you pay?")).toHaveFocus();
    expect(screen.getByLabelText("Date on the receipt")).toHaveAccessibleDescription(/from March 15, 2027 to June 1, 2027/);
    expect(screen.getByLabelText("Amount before discount")).toHaveAccessibleDescription(/type an amount/);
    expect(screen.getByLabelText("Receipt number")).toHaveAccessibleDescription(/type the number on your receipt/);
    fill({ ...good, "Date on the receipt": "2027-03-14" });
    send();
    expect(screen.getByLabelText("Date on the receipt")).toHaveFocus();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it.each([
    [() => Promise.resolve(refuse(409, "receipt_exists")), "We already have this receipt."],
    [() => Promise.resolve(refuse(429, "too_many_receipts")), "We are still checking the receipts you sent."],
    [() => Promise.resolve(refuse(429, "too_many_requests")), "Too many tries."],
    [() => Promise.resolve(refuse(409, "card_stopped")), "Please call us before you use your card."],
    [() => Promise.resolve(refuse(422, "validation_failed")), "We could not accept these details."],
    [() => Promise.reject(new TypeError("network")), "We are not sure that your receipt arrived."],
  ])("keeps what was typed and explains a refusal in its own words (%#)", async (reply, words) => {
    fetchMock.mockImplementation(reply);
    render(page(Receipt, sampleOverview()));
    fill(good);
    send();
    expect(await screen.findByRole("alert")).toHaveTextContent(words);
    expect(screen.queryByText("The server's own words")).toBeNull();
    expect(screen.getByLabelText("Where did you pay?")).toHaveValue("v1");
    expect(screen.getByRole("button", { name: "Send a receipt" })).toBeEnabled();
  });

  it("has no form for a stopped card, and speaks Filipino", () => {
    render(page(Receipt, sampleOverview({ notice: "suspended", cardCode: null })));
    expect(screen.queryByRole("combobox")).toBeNull();
    cleanup();
    render(page(Receipt, sampleOverview(), "fil"));
    fireEvent.click(screen.getByRole("button", { name: "Magpadala ng resibo" }));
    expect(screen.getByLabelText("Saan kayo nagbayad?")).toHaveAccessibleDescription("Pumili po ng lugar.");
    expect(screen.getByText(/mula Marso 15, 2027 hanggang Hunyo 1, 2027/)).toBeInTheDocument();
  });
});
