/**
 * Visitor contact "receipt" for the public seller check (UI21): once the details are accepted, the form is not
 * asked again for 24 hours. Held in module memory only, so a full page load clears it. Contact details are never
 * stored: only the time they were accepted. The search limit itself lives on the server (per device).
 */
const DAY_MS = 24 * 60 * 60 * 1000;

export type VerifySession = {
  hasValidReceipt: () => boolean;
  saveReceipt: () => void;
};

export function createVerifySession(now: () => number = Date.now): VerifySession {
  let receiptExpiresAt = 0;
  return {
    hasValidReceipt: () => receiptExpiresAt > now(),
    saveReceipt: () => {
      receiptExpiresAt = now() + DAY_MS;
    },
  };
}

/** One shared session per browser tab. */
export const verifySession = createVerifySession();
