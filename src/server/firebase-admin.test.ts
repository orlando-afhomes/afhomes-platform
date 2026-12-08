// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAdminApp } from "./firebase-admin";

const sdk = vi.hoisted(() => ({ getApp: vi.fn(), getApps: vi.fn(() => []), initializeApp: vi.fn() }));
vi.mock("firebase-admin/app", () => sdk);

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("FIREBASE_PROJECT_ID", "afhomes-platform");
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", undefined);
  vi.stubEnv("DATA_CONNECT_EMULATOR_HOST", undefined);
  vi.stubEnv("FIREBASE_STORAGE_BUCKET", undefined);
});
afterEach(() => vi.unstubAllEnvs());

it("connects a real project with the default credentials and its own storage bucket", () => {
  getAdminApp();
  expect(sdk.initializeApp).toHaveBeenCalledWith({ projectId: "afhomes-platform", storageBucket: "afhomes-platform.appspot.com" });
});

it("refuses emulator hosts on a real project", () => {
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", "127.0.0.1:9099");
  expect(() => getAdminApp()).toThrow("Emulator hosts are set for a non-demo project.");
  expect(sdk.initializeApp).not.toHaveBeenCalled();
});

it("refuses a demo project that runs without its emulators", () => {
  vi.stubEnv("FIREBASE_PROJECT_ID", "demo-afhomes");
  expect(() => getAdminApp()).toThrow("Demo project needs FIREBASE_AUTH_EMULATOR_HOST");
  expect(sdk.initializeApp).not.toHaveBeenCalled();
});
