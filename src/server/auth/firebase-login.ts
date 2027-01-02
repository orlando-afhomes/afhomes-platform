import "server-only";
import { getAuth } from "firebase-admin/auth";
import { ApiError } from "@/server/api/errors";
import { getAdminApp } from "@/server/firebase-admin";

/** Custom claim on the Firebase user: set while the person still has the starting password an administrator typed. */
export const MUST_CHANGE_PASSWORD_CLAIM = "mustChangePassword";

/**
 * Creates the Firebase login for a new account. With a starting password the person must change it
 * at first sign-in (claim set); without one they set their own through the reset email.
 * The password is passed to Firebase only: never stored, logged or audited.
 */
export async function createFirebaseLogin(email: string, displayName: string, password?: string): Promise<string> {
  const auth = getAuth(getAdminApp());
  const user = await auth.createUser({ email, displayName, ...(password ? { password } : {}) });
  if (password) {
    try {
      await auth.setCustomUserClaims(user.uid, { [MUST_CHANGE_PASSWORD_CLAIM]: true });
    } catch (error) {
      await auth.deleteUser(user.uid).catch(() => undefined);
      throw error;
    }
  }
  return user.uid;
}

/**
 * Changes the email a person signs in with, runs the database save, and puts the old sign-in email back when that save fails.
 * The new address starts unverified, as on a new account. Firebase ends the person's open sessions; the password stays.
 */
export async function withSignInEmail<T>(uid: string, email: string, save: () => Promise<T>): Promise<T> {
  const auth = getAuth(getAdminApp());
  const user = await auth.getUser(uid).catch((error: unknown) => {
    if (firebaseErrorCode(error) === "auth/user-not-found") return null;
    throw error;
  });
  if (!user) return save();
  try {
    await auth.updateUser(uid, { email, emailVerified: false });
  } catch (error) {
    const code = firebaseErrorCode(error);
    if (code === "auth/email-already-exists") throw new ApiError(409, "account_email_exists", "An account with this email already exists.");
    if (code === "auth/invalid-email") throw new ApiError(422, "validation_failed", "Enter a valid email address.", { email: "Enter a valid email address." });
    throw error;
  }
  try {
    return await save();
  } catch (error) {
    await auth.updateUser(uid, { email: user.email, emailVerified: user.emailVerified })
      .catch(() => console.error(`[auth] the sign-in email of ${uid} could not be put back after a failed save`));
    throw error;
  }
}

/** True until the person replaces the starting password an administrator typed. */
export async function hasStartingPassword(uid: string): Promise<boolean> {
  const user = await getAuth(getAdminApp()).getUser(uid).catch(() => null);
  return user?.customClaims?.[MUST_CHANGE_PASSWORD_CLAIM] === true;
}

export function firebaseErrorCode(error: unknown): string {
  return error instanceof Error && "code" in error ? String((error as { code: unknown }).code) : "";
}
