import "server-only";
import { getAuth } from "firebase-admin/auth";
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
