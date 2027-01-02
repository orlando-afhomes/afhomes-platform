import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { pickText } from "@/modules/customer-portal/text";
import { ERROR_TEXT, ErrorPanel } from "./error-panel";
import { OfflineBar } from "./offline-bar";
import { PhotoEditor } from "./photo-editor";
import { PHOTO_KEYS } from "./photo-text";
import { PhotoButton } from "./photo-button";
import { LanguageChoice, SizeChoice } from "./preferences";
import { TopBar } from "./top-bar";

const nav = vi.hoisted(() => ({ path: "/customer", back: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useRouter: () => ({ back: nav.back, refresh: vi.fn() }) }));

const barText = pickText("en", ["home", "points", "card", "profile", "back", "menu", "call", "callShort", "appName"]);

beforeEach(() => {
  nav.path = "/customer";
  nav.back.mockClear();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  // jsdom has no animations; the tests of the highlight add their own.
  Reflect.deleteProperty(Element.prototype, "animate");
});

describe("top bar and tabs", () => {
  it("has Home, Points, Card and Profile, and no Back on Home", () => {
    render(<TopBar text={barText} phoneHref="tel:1" />);
    expect([...screen.getByRole("navigation").querySelectorAll("a")].map((link) => link.textContent)).toEqual(["Home", "Points", "Card", "Profile"]);
    expect(screen.getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    expect(screen.queryByRole("link", { name: "Back" })).toBeNull();
  });

  it("goes back to the page before, or to the parent page when opened directly", () => {
    nav.path = "/customer/purchases";
    const { rerender } = render(<TopBar text={barText} phoneHref="tel:1" />);
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/customer/points");
    expect(screen.getByRole("link", { name: "Points" })).toHaveAttribute("aria-current", "true");
    nav.path = "/customer/card";
    rerender(<TopBar text={barText} phoneHref="tel:1" />);
    fireEvent.click(screen.getByRole("link", { name: "Back" }));
    expect(nav.back).toHaveBeenCalledTimes(1);
  });

  it.each([["/customer/claim", "/customer/points", "Points"], ["/customer/receipt", "/customer/purchases", "Points"], ["/customer/buy", "/customer/card", "Card"], ["/customer/bookings", "/customer", "Home"], ["/customer/bookings/room", "/customer/bookings", "Home"], ["/customer/bookings/table", "/customer/bookings", "Home"]])("knows the tab and the parent of %s", (path, up, tab) => {
    nav.path = path;
    render(<TopBar text={barText} phoneHref="tel:1" />);
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", up);
    expect(screen.getByRole("link", { name: tab })).toHaveAttribute("aria-current", "true");
  });

  it("always goes up to Home after a reload on a page under Points", () => {
    nav.path = "/customer/history";
    const { rerender } = render(<TopBar text={barText} phoneHref="tel:1" />);
    for (const parent of ["/customer/points", "/customer"]) {
      const back = screen.getByRole("link", { name: "Back" });
      expect(back).toHaveAttribute("href", parent);
      fireEvent.click(back);
      nav.path = parent;
      rerender(<TopBar text={barText} phoneHref="tel:1" />);
    }
    expect(nav.back).not.toHaveBeenCalled();
    expect(screen.queryByRole("link", { name: "Back" })).toBeNull();
  });
});

describe("the highlight", () => {
  const start = () => {
    // Every box is 40 px lower than the one before, so a slide from the first to the second starts 40 px up.
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(function (this: Element) {
      const top = ["normal", "large", "extra"].indexOf((this as HTMLElement).dataset.pill ?? "") * 40;
      return { left: 0, top, width: 100, height: 30 } as DOMRect;
    });
    const animate = vi.fn();
    Element.prototype.animate = animate;
    render(<SizeChoice size="normal" label="Text size" text={{ normal: "Normal", large: "Large", extra: "Extra large" }} />);
    expect(animate).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Large" }));
    return animate;
  };

  it("slides from the last choice to the new one", () => {
    const animate = start();
    expect(animate).toHaveBeenCalledTimes(1);
    expect(animate.mock.contexts[0]).toHaveAttribute("data-pill", "large");
    expect(animate.mock.calls[0]![0][0].transform).toBe("translate(0px, -40px) scale(1, 1)");
  });

  it("only changes place for a member who asked for less motion", () => {
    vi.spyOn(window, "matchMedia").mockReturnValue({ matches: true } as MediaQueryList);
    expect(start()).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: "Large" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("text size", () => {
  it("changes the page at once and saves the choice", () => {
    const { container } = render(<div className="member-root" data-size="normal"><SizeChoice size="normal" label="Text size" text={{ normal: "Normal", large: "Large", extra: "Extra large" }} /></div>);
    fireEvent.click(screen.getByRole("button", { name: "Large" }));
    expect(container.firstElementChild).toHaveAttribute("data-size", "large");
    expect(screen.getByRole("button", { name: "Large" })).toHaveAttribute("aria-pressed", "true");
  });
});

describe("connection problems", () => {
  it("shows the offline message only without internet", () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(true);
    render(<OfflineBar text={pickText("fil", ["offline", "tryAgain"])} />);
    expect(screen.queryByRole("button")).toBeNull();
    online.mockReturnValue(false);
    act(() => { window.dispatchEvent(new Event("offline")); });
    expect(screen.getByRole("status")).toHaveTextContent("Walang internet.");
    expect(screen.getByRole("button", { name: "Subukan ulit" })).toBeInTheDocument();
  });

  it("keeps the page and points to the message when a tap needs the internet", () => {
    const online = vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const retry = vi.fn();
    const reached = vi.fn((event: React.MouseEvent) => event.preventDefault());
    render(
      <div className="member-root" onClick={reached}>
        <OfflineBar text={pickText("en", ["offline", "tryAgain"])} />
        <TopBar text={barText} phoneHref="tel:1" />
        <LanguageChoice language="en" label="Language" />
        <ErrorPanel phoneHref="tel:2" onRetry={retry} />
      </div>,
    );
    const message = screen.getByText(/No internet connection/);
    const retryPage = screen.getAllByRole("button", { name: "Try again" })[1];
    for (const target of [screen.getByRole("link", { name: "Points" }), screen.getByRole("button", { name: "Filipino" }), retryPage]) {
      message.blur();
      // False: the browser's own action was stopped.
      expect(fireEvent.click(target)).toBe(false);
      expect(message).toHaveFocus();
    }
    expect(reached).not.toHaveBeenCalled();
    expect(retry).not.toHaveBeenCalled();
    expect(document.cookie).not.toContain("afhomes_member_language");
    fireEvent.click(screen.getAllByRole("link", { name: "Call AFhomes" })[0]);
    expect(reached).toHaveBeenCalledTimes(1);
    online.mockReturnValue(true);
    fireEvent.click(screen.getByRole("link", { name: "Points" }));
    expect(reached).toHaveBeenCalledTimes(2);
  });

  it.each(["en", "fil"] as const)("shows the error page in the page's language (%s) with Try again", (language) => {
    const retry = vi.fn();
    render(<div className="member-root" lang={language}><ErrorPanel phoneHref="tel:1" onRetry={retry} /></div>);
    expect(screen.getByRole("heading")).toHaveTextContent(ERROR_TEXT.title[language]);
    fireEvent.click(screen.getByRole("button", { name: ERROR_TEXT.retry[language] }));
    expect(retry).toHaveBeenCalledTimes(1);
    for (const text of Object.values(ERROR_TEXT)) expect(text.en && text.fil).toBeTruthy();
  });
});

describe("picture editor", () => {
  const text = pickText("en", PHOTO_KEYS);
  const props = () => ({ language: "en" as const, text, onClose: vi.fn(), onSaved: vi.fn() });
  const pick = (file: File) => fireEvent.change(screen.getByLabelText("Choose a picture", { selector: "input" }), { target: { files: [file] } });

  function stubPictures(readable = true) {
    vi.stubGlobal("Image", class { src = ""; naturalWidth = 3000; naturalHeight = 4000; decode = () => (readable ? Promise.resolve() : Promise.reject(new Error("bad"))); });
    vi.stubGlobal("URL", Object.assign(URL, { createObjectURL: () => "blob:1", revokeObjectURL: () => undefined }));
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({ drawImage, fillRect: vi.fn() } as unknown as null);
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((done) => done(new Blob(["x"], { type: "image/jpeg" })));
    return drawImage;
  }

  it("shrinks the picture, moves it with the keyboard, zooms it and sends a small JPEG", async () => {
    const drawImage = stubPictures();
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ photoUrl: "/api/v1/portal/photo/f1" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const handlers = props();
    render(<PhotoEditor hasPhoto={false} {...handlers} />);
    pick(new File(["x"], "me.png", { type: "image/png" }));
    const circle = await screen.findByRole("group", { name: "Your picture. Use the arrow keys to move it." });
    // 3000 x 4000 becomes 1200 x 1600 on the phone; the circle first shows the whole width.
    await waitFor(() => expect(drawImage).toHaveBeenLastCalledWith(expect.anything(), 0, 72, 1200, 1200, 0, 0, 512, 512));
    fireEvent.keyDown(circle, { key: "ArrowDown" });
    await waitFor(() => expect(drawImage).toHaveBeenLastCalledWith(expect.anything(), 0, 132, 1200, 1200, 0, 0, 512, 512));
    fireEvent.change(screen.getByRole("slider", { name: "Picture size" }), { target: { value: "2" } });
    await waitFor(() => expect(drawImage).toHaveBeenLastCalledWith(expect.anything(), 300, 432, 600, 600, 0, 0, 512, 512));
    fireEvent.click(screen.getByRole("button", { name: "Use this picture" }));
    await waitFor(() => expect(handlers.onSaved).toHaveBeenCalledWith("/api/v1/portal/photo/f1"));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/portal/photo", expect.objectContaining({ method: "POST", headers: { "Content-Type": "image/jpeg" } }));
  });

  it("moves with one finger, zooms with two and never jumps between them", async () => {
    const drawImage = stubPictures();
    vi.spyOn(HTMLCanvasElement.prototype, "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, 200, 200));
    render(<PhotoEditor hasPhoto={false} {...props()} />);
    pick(new File(["x"], "me.png", { type: "image/png" }));
    const circle = await screen.findByRole("group", { name: /Use the arrow keys/ });
    const shown = () => drawImage.mock.lastCall!.slice(1, 5);
    const touch = (kind: "Down" | "Move" | "Up", pointerId: number, clientX: number, clientY: number) => {
      const event = new MouseEvent(`pointer${kind.toLowerCase()}`, { bubbles: true, clientX, clientY });
      fireEvent(circle, Object.assign(event, { pointerId }));
    };
    await waitFor(() => expect(shown()).toEqual([0, 72, 1200, 1200]));
    touch("Down", 1, 50, 100);
    touch("Down", 2, 150, 100);
    // The second finger resting on the picture changes nothing, however often it reports the same place.
    touch("Move", 1, 50, 100);
    touch("Move", 2, 150, 100);
    expect(shown()).toEqual([0, 72, 1200, 1200]);
    // Twice as far apart around the same middle: twice as large, and the middle stays.
    touch("Move", 1, 0, 100);
    touch("Move", 2, 200, 100);
    expect(shown()[2]).toBeCloseTo(600);
    expect((shown()[0] as number) + 300).toBeCloseTo(600);
    // The finger that stays keeps working after the other one lifts.
    touch("Up", 1, 0, 100);
    const top = shown()[1] as number;
    touch("Move", 2, 200, 90);
    expect(shown()[1]).toBeCloseTo(top + 30);
    touch("Up", 2, 200, 90);
    touch("Move", 2, 0, 0);
    expect(shown()[1]).toBeCloseTo(top + 30);
  });

  it("tells screen readers the language of the dialog, which is outside the page wrapper", () => {
    render(<PhotoEditor hasPhoto={false} {...props()} language="fil" text={pickText("fil", PHOTO_KEYS)} />);
    expect(screen.getByRole("dialog")).toHaveAttribute("lang", "fil");
  });

  it("keeps the initials under a new picture until it has loaded", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ photoUrl: "/api/v1/portal/photo/f2" }), { status: 200 })));
    stubPictures();
    const { container } = render(<PhotoButton name="Rosa Santos" tier="gold" language="en" photoUrl={null} text={text} />);
    fireEvent.click(screen.getByRole("button", { name: "Add my picture" }));
    await screen.findByRole("dialog");
    pick(new File(["x"], "me.png", { type: "image/png" }));
    fireEvent.click(await screen.findByRole("button", { name: "Use this picture" }));
    await waitFor(() => expect(container.querySelector(".member-face img")).toHaveAttribute("src", "/api/v1/portal/photo/f2"));
    expect(container.querySelector(".member-face")).toHaveTextContent("RS");
  });

  it("explains a wrong, too large or unreadable file", async () => {
    stubPictures(false);
    render(<PhotoEditor hasPhoto={false} {...props()} />);
    pick(new File(["x"], "me.pdf", { type: "application/pdf" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("JPG, PNG or WebP");
    const large = new File(["x"], "me.png", { type: "image/png" });
    Object.defineProperty(large, "size", { value: 26_000_000 });
    pick(large);
    expect(await screen.findByText(/too large/)).toBeInTheDocument();
    pick(new File(["x"], "me.png", { type: "image/png" }));
    expect(await screen.findByText(/could not open that picture/)).toBeInTheDocument();
  });

  it("removes the picture", async () => {
    const fetchMock = vi.fn(async () => new Response(JSON.stringify({ photoUrl: null }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const handlers = props();
    render(<PhotoEditor hasPhoto {...handlers} />);
    fireEvent.click(screen.getByRole("button", { name: "Remove my picture" }));
    await waitFor(() => expect(handlers.onSaved).toHaveBeenCalledWith(null));
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/portal/photo", expect.objectContaining({ method: "DELETE" }));
  });
});
