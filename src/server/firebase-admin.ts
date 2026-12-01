import "server-only";
import { cert, getApp, getApps, initializeApp, type App } from "firebase-admin/app";

/** Hosted Vercel builds only: the Preview pilot and the public staging demo on the Production address (owner, 2026-12-01). */
const STAGING_VERCEL_ENVS = new Set(["preview", "production"]);

function previewCredential(projectId: string) {
  const secret = process.env.FIREBASE_STAGING_SERVICE_ACCOUNT_JSON;
  if (!secret) return undefined;
  if (!STAGING_VERCEL_ENVS.has(process.env.VERCEL_ENV ?? "") || projectId !== "afhomes-staging" || process.env.FIREBASE_STORAGE_EMULATOR_HOST) {
    throw new Error("Firebase staging credential is not allowed here.");
  }
  try {
    const account = JSON.parse(secret);
    if (account.project_id !== projectId || typeof account.client_email !== "string" || typeof account.private_key !== "string") {
      throw new Error();
    }
    return cert({ projectId, clientEmail: account.client_email, privateKey: account.private_key });
  } catch {
    throw new Error("Invalid Firebase staging credential.");
  }
}

/**
 * The one place the trusted server connects to Firebase. Local work runs on
 * emulators under a `demo-` project, which cannot reach a real Firebase project.
 * The guards below stop an emulator host from mixing with a real project, and a
 * demo project from silently running without its emulators.
 */
export function getAdminApp(): App {
  const projectId = process.env.FIREBASE_PROJECT_ID ?? "demo-afhomes";
  const emulatorsSet = Boolean(process.env.FIREBASE_AUTH_EMULATOR_HOST && process.env.DATA_CONNECT_EMULATOR_HOST);
  if (projectId.startsWith("demo-") && !emulatorsSet) {
    throw new Error("Demo project needs FIREBASE_AUTH_EMULATOR_HOST and DATA_CONNECT_EMULATOR_HOST (run with scripts/api-local.env).");
  }
  if (!projectId.startsWith("demo-") && (process.env.FIREBASE_AUTH_EMULATOR_HOST || process.env.DATA_CONNECT_EMULATOR_HOST)) {
    throw new Error("Emulator hosts are set for a non-demo project. Refusing to start.");
  }
  if (getApps().length) return getApp();
  const credential = previewCredential(projectId);
  return initializeApp({
    projectId,
    storageBucket: process.env.FIREBASE_STORAGE_BUCKET ?? `${projectId}.appspot.com`,
    ...(credential ? { credential } : {}),
  });
}
