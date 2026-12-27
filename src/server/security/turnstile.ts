import "server-only";
import { ApiError } from "@/server/api/errors";

const SITEVERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export const TURNSTILE_ACTIONS = ["login", "verify", "registration", "member"] as const;
export type TurnstileAction = (typeof TURNSTILE_ACTIONS)[number];

/**
 * Checks a Cloudflare Turnstile token. It fails closed: a missing token, a failed check, a wrong action, a network
 * error or a missing secret all stop the request. Tokens work once, so a replay fails too.
 * The automated-test pass below is inert outside NODE_ENV "test", so a production build cannot use it.
 */
export async function verifyTurnstile(token: unknown, ip: string | null, action: TurnstileAction): Promise<void> {
  if (process.env.NODE_ENV === "test" && process.env.TURNSTILE_TEST_PASS === "1") return;
  const secret = process.env.TURNSTILE_SECRET_KEY?.trim();
  if (!secret) throw new ApiError(503, "robot_check_unavailable", "The robot check is not available right now. Try again later.");
  if (typeof token !== "string" || token.length < 10 || token.length > 4096) {
    throw new ApiError(400, "robot_check_failed", "Complete the robot check and try again.");
  }
  let outcome: { success?: boolean; action?: string } | null = null;
  try {
    const body = new URLSearchParams({ secret, response: token });
    if (ip) body.set("remoteip", ip);
    const response = await fetch(SITEVERIFY_URL, { method: "POST", body, signal: AbortSignal.timeout(8000) });
    outcome = response.ok ? ((await response.json()) as { success?: boolean; action?: string }) : null;
  } catch {
    throw new ApiError(503, "robot_check_unavailable", "The robot check is not available right now. Try again later.");
  }
  if (!outcome) throw new ApiError(503, "robot_check_unavailable", "The robot check is not available right now. Try again later.");
  // Cloudflare's published test keys return no action, so a missing action is accepted; a different one is not.
  if (!outcome.success || (outcome.action && outcome.action !== action)) {
    throw new ApiError(400, "robot_check_failed", "The robot check did not pass. Try again.");
  }
}
