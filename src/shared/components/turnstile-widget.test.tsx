import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { TurnstileWidget } from "./turnstile-widget";

afterEach(() => {
  cleanup();
  vi.unstubAllEnvs();
  delete (window as { turnstile?: unknown }).turnstile;
});

describe("Turnstile widget", () => {
  it("exposes the robot check as a labelled group", () => {
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
    (window as { turnstile?: unknown }).turnstile = { render: () => "widget-1", reset: () => undefined, remove: () => undefined };
    render(<TurnstileWidget action="login" onToken={() => undefined} />);
    expect(screen.getByRole("group", { name: "Robot check" })).toBeInTheDocument();
  });

  it("clips Cloudflare's red test line only for a test key, on any page that shows the widget", () => {
    (window as { turnstile?: unknown }).turnstile = { render: () => "widget-1", reset: () => undefined, remove: () => undefined };
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "1x00000000000000000000AA");
    const { unmount } = render(<TurnstileWidget action="verify" onToken={() => undefined} />);
    expect(screen.getByRole("group", { name: "Robot check" })).toHaveStyle({ height: "50px", overflow: "hidden" });
    unmount();
    vi.stubEnv("NEXT_PUBLIC_TURNSTILE_SITE_KEY", "0xREALLOOKINGSITEKEY");
    render(<TurnstileWidget action="verify" onToken={() => undefined} />);
    expect(screen.getByRole("group", { name: "Robot check" }).getAttribute("style")).toBeNull();
  });
});
