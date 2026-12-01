// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { getAdminApp } from "./firebase-admin";

const sdk = vi.hoisted(() => ({ cert: vi.fn(), getApps: vi.fn(() => []), initializeApp: vi.fn() }));
vi.mock("firebase-admin/app", () => sdk);

const credential = { project_id: "afhomes-staging", client_email: "staging@example.test", private_key: "fake-test-key" };

beforeEach(() => {
  vi.clearAllMocks();
  vi.stubEnv("FIREBASE_PROJECT_ID", "afhomes-staging");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("FIREBASE_STAGING_SERVICE_ACCOUNT_JSON", JSON.stringify(credential));
  vi.stubEnv("FIREBASE_AUTH_EMULATOR_HOST", undefined);
  vi.stubEnv("DATA_CONNECT_EMULATOR_HOST", undefined);
  vi.stubEnv("FIREBASE_STORAGE_EMULATOR_HOST", undefined);
  sdk.cert.mockReturnValue("firebase-credential");
});
afterEach(() => vi.unstubAllEnvs());

it.each(["preview", "production"])("uses the staging credential on the hosted Vercel %s build", (vercelEnv) => {
  vi.stubEnv("VERCEL_ENV", vercelEnv);
  getAdminApp();
  expect(sdk.cert).toHaveBeenCalledWith({
    projectId: credential.project_id, clientEmail: credential.client_email, privateKey: credential.private_key,
  });
  expect(sdk.initializeApp).toHaveBeenCalledWith(expect.objectContaining({ projectId: "afhomes-staging", credential: "firebase-credential" }));
});

it("refuses to apply the credential outside a hosted Vercel build or with a different project key", () => {
  vi.stubEnv("VERCEL_ENV", "development");
  expect(() => getAdminApp()).toThrow("Firebase staging credential is not allowed here.");
  vi.stubEnv("VERCEL_ENV", undefined);
  expect(() => getAdminApp()).toThrow("Firebase staging credential is not allowed here.");
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("FIREBASE_STAGING_SERVICE_ACCOUNT_JSON", JSON.stringify({ ...credential, project_id: "different-project" }));
  expect(() => getAdminApp()).toThrow("Invalid Firebase staging credential.");
  expect(sdk.cert).not.toHaveBeenCalled();
});

it("keeps the normal Firebase credential resolution when no Preview credential is configured", () => {
  vi.stubEnv("FIREBASE_STAGING_SERVICE_ACCOUNT_JSON", undefined);
  getAdminApp();
  expect(sdk.initializeApp).toHaveBeenCalledWith({ projectId: "afhomes-staging", storageBucket: process.env.FIREBASE_STORAGE_BUCKET ?? "afhomes-staging.appspot.com" });
  expect(sdk.cert).not.toHaveBeenCalled();
});
