import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { portalTranslate } from "@/modules/customer-portal/text";
import type { PortalLanguage } from "@/modules/customer-portal/types";
import { openPage } from "./portal-call";
import { SignOutButton } from "./sign-out";
import { ActivateView, SignInView } from "./views/door-views";

vi.mock("./portal-call", async (original) => ({ ...(await original<typeof import("./portal-call")>()), openPage: vi.fn() }));

const VIP = "26031500012G1C01S";
const door = (language: PortalLanguage = "en") => ({ t: portalTranslate(language), language });
const answer = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const refuse = (status: number, code: string) => answer(status, { error: { code, message: "The server's own words" } });
const fetchMock = vi.fn<(url: string, init: RequestInit) => Promise<Response>>();
const sent = (call = 0) => JSON.parse(String(fetchMock.mock.calls[call][1].body)) as Record<string, string>;

let tokens = 0;
beforeEach(() => {
  tokens = 0;
  fetchMock.mockReset();
  vi.mocked(openPage).mockClear();
  window.localStorage.clear();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
  let give: (token: string) => void = () => undefined;
  (window as { turnstile?: unknown }).turnstile = {
    render: (_: HTMLElement, options: { callback: typeof give; action: string }) => {
      expect(options.action).toBe("member");
      give = options.callback;
      queueMicrotask(() => give(`token-${++tokens}`));
      return "widget";
    },
    reset: () => queueMicrotask(() => give(`token-${++tokens}`)),
    remove: () => undefined,
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
  delete (window as { turnstile?: unknown }).turnstile;
});

describe("member sign-in", () => {
  it("signs in with a VIP Number typed loosely, clears the PIN and opens Home with a full page load", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(answer(200, { ok: true }));
    render(<SignInView {...door()} />);
    await user.type(screen.getByLabelText("VIP Number"), "260315-00012 g1 c01s");
    await user.type(screen.getByLabelText("PIN"), "472913");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(openPage).toHaveBeenCalledWith("/customer"));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/portal/sign-in");
    expect(sent()).toEqual({ vipNumber: VIP, pin: "472913", turnstileToken: "token-1" });
    expect(screen.getByLabelText("PIN")).toHaveValue("");
    expect(window.localStorage.getItem("afhomes_vip_number")).toBeNull();
  });

  it("shows one general answer for a refusal, clears the PIN and uses a fresh robot check for the next try", async () => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(async () => refuse(401, "sign_in_failed"));
    render(<SignInView {...door()} />);
    await user.type(screen.getByLabelText("VIP Number"), VIP);
    for (const [index, token] of ["token-1", "token-2"].entries()) {
      await user.type(screen.getByLabelText("PIN"), "472913");
      await user.click(screen.getByRole("button", { name: "Sign in" }));
      expect(await screen.findByRole("alert")).toHaveTextContent("We could not sign you in.");
      expect(screen.queryByText("The server's own words")).toBeNull();
      expect(screen.getByLabelText("PIN")).toHaveValue("");
      expect(sent(index).turnstileToken).toBe(token);
    }
    expect(openPage).not.toHaveBeenCalled();
  });

  it.each([
    [() => Promise.resolve(refuse(429, "too_many_requests")), "Too many tries."],
    [() => Promise.resolve(refuse(400, "robot_check_failed")), "The robot check did not finish."],
    [() => Promise.resolve(new Response("<html>", { status: 502 })), "Something went wrong on our side."],
    [() => Promise.reject(new TypeError("network")), "There is no internet connection."],
  ])("explains a failed try in plain words (%#)", async (reply, words) => {
    const user = userEvent.setup();
    fetchMock.mockImplementation(reply);
    render(<SignInView {...door()} />);
    await user.type(screen.getByLabelText("VIP Number"), VIP);
    await user.type(screen.getByLabelText("PIN"), "472913");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent(words);
  });

  it("checks both fields first, ties each error to its field and calls nothing", async () => {
    const user = userEvent.setup();
    render(<SignInView {...door("fil")} />);
    await user.click(screen.getByRole("button", { name: "Mag-sign in" }));
    expect(screen.getByLabelText("VIP Number")).toHaveAccessibleDescription(/Pakitingnan po ang VIP Number/);
    expect(screen.getByLabelText("VIP Number")).toHaveFocus();
    expect(screen.getByLabelText("PIN")).toHaveAccessibleDescription(/May 6 na numero ang PIN ninyo/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("remembers the VIP Number only when asked, and forgets it at once when unticked", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(answer(200, { ok: true }));
    const { unmount } = render(<SignInView {...door()} />);
    const tick = () => screen.getByRole("checkbox", { name: "Remember my VIP Number on this phone" });
    expect(tick()).not.toBeChecked();
    await user.click(tick());
    await user.type(screen.getByLabelText("VIP Number"), VIP);
    await user.type(screen.getByLabelText("PIN"), "472913");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(window.localStorage.getItem("afhomes_vip_number")).toBe(VIP));
    unmount();
    render(<SignInView {...door()} />);
    expect(screen.getByLabelText("VIP Number")).toHaveValue(VIP);
    await user.click(tick());
    expect(window.localStorage.getItem("afhomes_vip_number")).toBeNull();
  });

  it("lets the member paste, see and hide the PIN", async () => {
    const user = userEvent.setup();
    render(<SignInView {...door()} />);
    const pin = screen.getByLabelText("PIN");
    expect(pin).toHaveAttribute("type", "password");
    expect(pin).toHaveAttribute("inputmode", "numeric");
    expect(pin).toHaveAttribute("autocomplete", "current-password");
    await user.click(pin);
    await user.paste("47 29 13 88");
    expect(pin).toHaveValue("472913");
    await user.click(screen.getByRole("button", { name: "Show PIN" }));
    expect(pin).toHaveAttribute("type", "text");
    expect(screen.getByRole("button", { name: "Hide PIN" })).toBeInTheDocument();
  });

  it("explains what to do about a forgotten or locked PIN and links to the activation page", () => {
    render(<SignInView {...door()} />);
    expect(screen.getByText(/visit the AFhomes office with a valid photo ID. Our staff/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "I have an activation code" })).toHaveAttribute("href", "/customer/activate");
  });
});

describe("opening the app the first time", () => {
  async function toStepTwo(user: ReturnType<typeof userEvent.setup>) {
    await user.type(screen.getByLabelText("VIP Number"), VIP);
    await user.type(screen.getByLabelText("Activation code"), "1234 5678");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByRole("heading", { level: 1, name: "Choose your PIN" })).toHaveFocus();
  }
  async function choose(user: ReturnType<typeof userEvent.setup>, pin: string, again = pin) {
    await user.type(screen.getByLabelText("New PIN"), pin);
    await user.type(screen.getByLabelText("Type the PIN again"), again);
    await user.click(screen.getByRole("button", { name: "Open my app" }));
  }

  it("takes the VIP Number and code, then a PIN typed twice, and opens Home", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(answer(200, { ok: true }));
    render(<ActivateView {...door()} />);
    expect(screen.getByLabelText("Activation code")).toHaveAttribute("autocomplete", "one-time-code");
    await toStepTwo(user);
    expect(screen.getByLabelText("New PIN")).toHaveAttribute("autocomplete", "new-password");
    await choose(user, "472913");
    await waitFor(() => expect(openPage).toHaveBeenCalledWith("/customer"));
    expect(fetchMock.mock.calls[0][0]).toBe("/api/v1/portal/activate");
    expect(sent()).toMatchObject({ vipNumber: VIP, code: "12345678", pin: "472913" });
    expect(screen.getByLabelText("New PIN")).toHaveValue("");
  });

  it("stops an incomplete code before the PIN step", async () => {
    const user = userEvent.setup();
    render(<ActivateView {...door()} />);
    await user.type(screen.getByLabelText("VIP Number"), VIP);
    await user.type(screen.getByLabelText("Activation code"), "1234");
    await user.click(screen.getByRole("button", { name: "Continue" }));
    expect(screen.getByLabelText("Activation code")).toHaveAccessibleDescription(/The code has 8 numbers/);
    expect(screen.queryByLabelText("New PIN")).toBeNull();
  });

  it("shows each rule while typing and refuses an easy or different PIN without calling the server", async () => {
    const user = userEvent.setup();
    render(<ActivateView {...door()} />);
    await toStepTwo(user);
    const done = (rule: string) => screen.getByText(rule).closest("li")!.hasAttribute("data-done");
    await user.type(screen.getByLabelText("New PIN"), "123456");
    expect(done("6 numbers")).toBe(true);
    expect(done("Not easy to guess, like 111111 or 123456")).toBe(false);
    await user.click(screen.getByRole("button", { name: "Open my app" }));
    expect(screen.getByLabelText("New PIN")).toHaveAccessibleDescription(/easy to guess/);
    await user.clear(screen.getByLabelText("New PIN"));
    await choose(user, "472913", "472914");
    expect(screen.getByLabelText("Type the PIN again")).toHaveAccessibleDescription(/not the same/);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("asks only for another PIN when the server finds it weak", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(refuse(422, "weak_pin"));
    render(<ActivateView {...door()} />);
    await toStepTwo(user);
    await choose(user, "031560");
    await waitFor(() => expect(screen.getByLabelText("New PIN")).toHaveAccessibleDescription(/Do not use your birthday/));
    expect(screen.getByLabelText("New PIN")).toHaveValue("");
    expect(screen.getByLabelText("Type the PIN again")).toHaveValue("");
  });

  it("goes back to the code with one general answer and an empty code when it is refused", async () => {
    const user = userEvent.setup();
    fetchMock.mockResolvedValue(refuse(401, "code_failed"));
    render(<ActivateView {...door()} />);
    await toStepTwo(user);
    await choose(user, "472913");
    expect(await screen.findByRole("alert")).toHaveTextContent("We could not open your app with that VIP Number and code.");
    expect(screen.getByLabelText("Activation code")).toHaveValue("");
    expect(screen.getByLabelText("VIP Number")).toHaveValue(VIP);
    expect(screen.queryByRole("link", { name: "Sign in" })).toBeNull();
  });

  it.each([
    ["the answer is lost", () => Promise.reject(new TypeError("network"))],
    ["the server fails", () => Promise.resolve(new Response("<html>", { status: 502 }))],
  ])("offers sign-in with the chosen PIN when %s, and still does when the code is then refused", async (_name, lost) => {
    const user = userEvent.setup();
    fetchMock.mockImplementationOnce(lost).mockResolvedValueOnce(refuse(401, "code_failed"));
    render(<ActivateView {...door()} />);
    await toStepTwo(user);
    for (let tries = 0; tries < 2; tries++) {
      await choose(user, "472913");
      await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(tries + 1));
      expect(await screen.findByRole("alert")).toHaveTextContent("Your app may already be open. Please sign in with the PIN you just chose.");
      expect(screen.getByRole("link", { name: "Sign in" })).toHaveAttribute("href", "/customer/sign-in");
    }
    expect(screen.queryByText(/ask the AFhomes office for a new code/)).toBeNull();
  });

  it("only speaks of the connection when the phone was offline before sending", async () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    const user = userEvent.setup();
    fetchMock.mockRejectedValue(new TypeError("network"));
    render(<ActivateView {...door()} />);
    await toStepTwo(user);
    await choose(user, "472913");
    expect(await screen.findByRole("alert")).toHaveTextContent("There is no internet connection.");
    vi.restoreAllMocks();
  });
});

describe("signing out", () => {
  const text = { signOut: "Sign out", noInternet: "No internet", serverError: "Server problem" };

  it("opens the sign-in page with a full page load, also when the session had already ended", async () => {
    for (const reply of [answer(200, { ok: true }), refuse(401, "unauthenticated")]) {
      fetchMock.mockResolvedValueOnce(reply);
      render(<SignOutButton text={text} />);
      fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
      await waitFor(() => expect(openPage).toHaveBeenCalledWith("/customer/sign-in"));
      vi.mocked(openPage).mockClear();
      cleanup();
    }
  });

  it("does not pretend to sign out when the server was not reached", async () => {
    fetchMock.mockRejectedValue(new TypeError("network"));
    render(<SignOutButton text={text} />);
    fireEvent.click(screen.getByRole("button", { name: "Sign out" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("No internet");
    expect(openPage).not.toHaveBeenCalled();
  });
});
