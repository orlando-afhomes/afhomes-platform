import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/dom";
import { beforeEach } from "vitest";

// jsdom queries on large tables can pass 1s (the default wait) when the full suite runs.
configure({ asyncUtilTimeout: 10_000 });

// The customer wizard keeps in-progress form state in sessionStorage so a browser
// refresh resumes the same step. Tests must start from a clean session.
beforeEach(() => {
  if (typeof window !== "undefined") window.sessionStorage.clear();
});

// jsdom lacks these browser APIs required by the shadcn/ui and Base UI components
// (Table, Modal, Drawer, responsive hooks). Minimal no-op shims for tests.
class MockResizeObserver {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = MockResizeObserver as unknown as typeof ResizeObserver;
}

// Step navigation scrolls the dialog body; jsdom has no Element.scrollTo.
if (typeof Element !== "undefined" && typeof Element.prototype.scrollTo === "undefined") {
  Element.prototype.scrollTo = () => undefined;
}

if (typeof window !== "undefined" && typeof window.matchMedia === "undefined") {
  window.matchMedia = (() => ({
    matches: false,
    media: "",
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  })) as unknown as typeof window.matchMedia;
}
