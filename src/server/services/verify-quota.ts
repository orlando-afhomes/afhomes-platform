import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { planQuota, resetLabel, VERIFY_LIMIT_DEFAULT, verifyLimitProblem, type QuotaRow, type VerifyLimit } from "@/modules/verify-limit/rules";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { ApiError } from "@/server/api/errors";
import { dbRead, dbWrite, uniqueViolation } from "@/server/db";
import { invalid, newId, transact } from "@/server/services/common";

const SETTINGS_KEY = "public-security";
/** The longest reset time is one week, so a row this old is past any window and safe to delete. */
const CLEANUP_AFTER_MS = 14 * 24 * 3_600_000;

type SettingsRow = { id: string; verifyMaxSearches: number; verifyResetHours: number };

async function loadSettingsRow(): Promise<SettingsRow | null> {
  const result = await dbRead<{ publicSecuritySettingss: SettingsRow[] }>(
    `query { publicSecuritySettingss(where: { key: { eq: "${SETTINGS_KEY}" } }, limit: 1) { id verifyMaxSearches verifyResetHours } }`,
  );
  return result.publicSecuritySettingss[0] ?? null;
}

/** The saved limit, or the default of 3 tries and 24 hours when no one has changed it. */
export async function loadVerifyLimit(): Promise<VerifyLimit> {
  const row = await loadSettingsRow();
  return row ? { maxSearches: row.verifyMaxSearches, resetHours: row.verifyResetHours } : { ...VERIFY_LIMIT_DEFAULT };
}

/** Super Administrator only (settings.security.manage). The change and its audit row commit together. */
export async function updateVerifyLimit(actor: Actor, input: VerifyLimit & { reason: string }): Promise<VerifyLimit> {
  requireOperation(actor, "settings.security.manage");
  const reason = input.reason.trim();
  if (!reason) throw invalid("Enter the reason.");
  const problem = verifyLimitProblem(input);
  if (problem) throw invalid(problem);
  const row = await loadSettingsRow();
  const previous = row ? { maxSearches: row.verifyMaxSearches, resetHours: row.verifyResetHours } : { ...VERIFY_LIMIT_DEFAULT };
  const describe = (limit: VerifyLimit) => `${limit.maxSearches} tries, reset after ${resetLabel(limit.resetHours)}`;
  const audit = [{
    action: BUSINESS_AUDIT_ACTIONS.VERIFY_LIMIT_CHANGED,
    entityType: "public-security-settings",
    entityId: "verify-limit",
    details: { module: "organization", previousValue: describe(previous), newValue: describe(input), reason },
  }];
  const data = { verifyMaxSearches: input.maxSearches, verifyResetHours: input.resetHours };
  if (row) {
    await transact(actor, { variableDefinitions: "$id: UUID!, $d: PublicSecuritySettings_Data!", fields: "settings: publicSecuritySettings_update(id: $id, data: $d)", variables: { id: row.id, d: data }, audit });
  } else {
    await transact(actor, { variableDefinitions: "$d: PublicSecuritySettings_Data!", fields: "settings: publicSecuritySettings_insert(data: $d)", variables: { d: { id: newId(), key: SETTINGS_KEY, ...data } }, audit });
  }
  return { maxSearches: input.maxSearches, resetHours: input.resetHours };
}

type StoredRow = QuotaRow & { key: string };

/**
 * Use one search for this device. Throws 429 with the reset time once the device (or, at a higher ceiling, its
 * internet address) has used all its tries. `ipKey` is null when the address is unknown, so only the device counts.
 * shortcut: read-then-write, so two requests in the same instant may allow one extra search; upgrade to an atomic
 * SQL increment if abuse shows it. A first-search insert race retries once.
 */
export async function consumeVerifySearch(deviceKey: string, ipKey: string | null, nowMs = Date.now()): Promise<{ remaining: number; resetAt: string; limit: VerifyLimit }> {
  return consumeQuota(await loadVerifyLimit(), deviceKey, ipKey, nowMs, { code: "verify_limit_reached", message: "You have used all your searches for now." });
}

/**
 * IR-E75B: fixed limits for the other public endpoints. Their counters use their own keys (see `quotaKey` scope), so they
 * never use up the AA search tries.
 * shortcut: fixed numbers, not settable by the Super Administrator; make them settings if real users are blocked.
 */
export const REGISTRATION_LIMIT: VerifyLimit = { maxSearches: 5, resetHours: 24 };
export const REFERRAL_LIMIT: VerifyLimit = { maxSearches: 30, resetHours: 24 };

export function consumePublicQuota(kind: "registration" | "referral", deviceKey: string, ipKey: string | null, nowMs = Date.now()): Promise<{ remaining: number; resetAt: string; limit: VerifyLimit }> {
  return consumeQuota(kind === "registration" ? REGISTRATION_LIMIT : REFERRAL_LIMIT, deviceKey, ipKey, nowMs, {
    code: "request_limit_reached",
    message: kind === "registration" ? "Too many applications were sent from this device. Try again later or contact the office." : "Too many referral code checks. Try again later.",
  });
}

async function consumeQuota(limit: VerifyLimit, deviceKey: string, ipKey: string | null, nowMs: number, denied: { code: string; message: string }): Promise<{ remaining: number; resetAt: string; limit: VerifyLimit }> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const keys = ipKey ? [deviceKey, ipKey] : [deviceKey];
    const found = await dbRead<{ verifySearchQuotas: StoredRow[] }>(
      `query($keys: [String!]) { verifySearchQuotas(where: { key: { in: $keys } }) { id key windowStartedAt searches } }`,
      { keys },
    );
    const byKey = (key: string | null) => found.verifySearchQuotas.find((row) => row.key === key) ?? null;
    const deviceRow = byKey(deviceKey);
    const ipRow = byKey(ipKey);
    const plan = planQuota(deviceRow, ipRow, limit, nowMs);
    if (!plan.allowed) throw new ApiError(429, denied.code, denied.message, { resetAt: plan.resetAt, maxSearches: String(limit.maxSearches) });

    const writes: Array<{ existing: StoredRow | null; key: string; data: { searches: number; windowStartedAt: string } }> = [{ existing: deviceRow, key: deviceKey, data: plan.device }];
    if (ipKey) writes.push({ existing: ipRow, key: ipKey, data: plan.ip });
    const definitions: string[] = [];
    const fields: string[] = [];
    const variables: Record<string, unknown> = {};
    writes.forEach(({ existing, key, data }, index) => {
      definitions.push(`$d${index}: VerifySearchQuota_Data!`);
      if (existing) {
        definitions.push(`$id${index}: UUID!`);
        fields.push(`w${index}: verifySearchQuota_update(id: $id${index}, data: $d${index})`);
        variables[`id${index}`] = existing.id;
        variables[`d${index}`] = data;
      } else {
        fields.push(`w${index}: verifySearchQuota_insert(data: $d${index})`);
        variables[`d${index}`] = { id: newId(), key, ...data };
      }
    });
    try {
      await dbWrite(`mutation(${definitions.join(", ")}) @transaction {\n${fields.join("\n")}\n}`, variables);
    } catch (error) {
      if (attempt === 0 && uniqueViolation(error)) continue;
      throw error;
    }
    // Housekeeping now and then: drop counters whose window is long over.
    if (Math.random() < 0.05) {
      await dbWrite(`mutation($cutoff: Timestamp!) { verifySearchQuota_deleteMany(where: { windowStartedAt: { lt: $cutoff } }) }`, { cutoff: new Date(nowMs - CLEANUP_AFTER_MS).toISOString() }).catch(() => undefined);
    }
    return { remaining: plan.remaining, resetAt: plan.resetAt, limit };
  }
  throw new ApiError(503, "verify_unavailable", "Verification is not available right now. Try again later.");
}
