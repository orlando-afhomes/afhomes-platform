import "server-only";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { planQuota, resetLabel, VERIFY_IP_FACTOR, VERIFY_LIMIT_DEFAULT, verifyLimitProblem, type QuotaRow, type VerifyLimit } from "@/modules/verify-limit/rules";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { ApiError } from "@/server/api/errors";
import { dbRead, dbWrite, failedCheck, uniqueViolation } from "@/server/db";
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

/** Member app sign-in and activation. Every try counts; the lock after 5 wrong PINs is separate and belongs to the card. */
export const MEMBER_LIMIT: VerifyLimit = { maxSearches: 10, resetHours: 1 };

const PUBLIC_QUOTAS = {
  registration: { limit: REGISTRATION_LIMIT, message: "Too many applications were sent from this device. Try again later or contact the office." },
  referral: { limit: REFERRAL_LIMIT, message: "Too many referral code checks. Try again later." },
} as const;

/** Pictures one member may send in an hour. */
export const PHOTO_LIMIT: VerifyLimit = { maxSearches: 20, resetHours: 1 };

/** Receipts one member may send in a day. */
export const RECEIPT_LIMIT: VerifyLimit = { maxSearches: 20, resetHours: 24 };

/** Photos of receipts one member may send in a day: one for each receipt, and some to try again. */
export const RECEIPT_PHOTO_LIMIT: VerifyLimit = { maxSearches: 40, resetHours: 24 };

/** Changes of the automatic claiming switch: each one is kept in the audit history. */
export const CLAIM_LIMIT: VerifyLimit = { maxSearches: 30, resetHours: 1 };

/** Bookings, cancellations and waiting-list changes one member may send in an hour. */
export const BOOKING_LIMIT: VerifyLimit = { maxSearches: 30, resetHours: 1 };

const MEMBER_QUOTAS = {
  "member-signin": { limit: MEMBER_LIMIT, message: "Too many tries from this device. Wait one hour, then try again." },
  "member-activate": { limit: MEMBER_LIMIT, message: "Too many tries from this device. Wait one hour, then try again." },
  "member-photo": { limit: PHOTO_LIMIT, message: "You changed your picture many times. Wait one hour, then try again." },
  "member-receipt": { limit: RECEIPT_LIMIT, message: "You sent many receipts today. Try again tomorrow." },
  "member-receipt-photo": { limit: RECEIPT_PHOTO_LIMIT, message: "You sent many photos today. Try again tomorrow." },
  "member-booking": { limit: BOOKING_LIMIT, message: "You sent many bookings. Wait one hour, then try again." },
  "member-claim": { limit: CLAIM_LIMIT, message: "You changed this many times. Wait one hour, then try again." },
} as const;

export function consumePublicQuota(kind: keyof typeof PUBLIC_QUOTAS, deviceKey: string, ipKey: string | null, nowMs = Date.now()): Promise<{ remaining: number; resetAt: string; limit: VerifyLimit }> {
  const { limit, message } = PUBLIC_QUOTAS[kind];
  return consumeQuota(limit, deviceKey, ipKey, nowMs, { code: "request_limit_reached", message });
}

async function readQuotas(keys: readonly string[]): Promise<StoredRow[]> {
  const found = await dbRead<{ verifySearchQuotas: StoredRow[] }>(
    `query($keys: [String!]) { verifySearchQuotas(where: { key: { in: $keys } }) { id key windowStartedAt searches } }`,
    { keys },
  );
  return found.verifySearchQuotas;
}

const limitReached = (denied: { code: string; message: string }, limit: VerifyLimit, resetAt: string) =>
  new ApiError(429, denied.code, denied.message, { resetAt, maxSearches: String(limit.maxSearches) });

/** Housekeeping now and then: drop counters whose window is long over. */
async function dropOldCounters(nowMs: number): Promise<void> {
  if (Math.random() >= 0.05) return;
  await dbWrite(`mutation($cutoff: Timestamp!) { verifySearchQuota_deleteMany(where: { windowStartedAt: { lt: $cutoff } }) }`, { cutoff: new Date(nowMs - CLEANUP_AFTER_MS).toISOString() }).catch(() => undefined);
}

/**
 * The member app limits. The database itself counts, and only while a try is left, so any number of requests at the same moment
 * can never pass more than the limit. The device (or member) and its internet address count together or not at all.
 */
export async function consumeMemberQuota(kind: keyof typeof MEMBER_QUOTAS, ownKey: string, ipKey: string | null, nowMs = Date.now()): Promise<void> {
  const { limit, message } = MEMBER_QUOTAS[kind];
  const keys = ipKey ? [ownKey, ipKey] : [ownKey];
  const variables = Object.fromEntries(keys.map((key, index) => [`k${index}`, key]));
  const definitions = keys.map((_, index) => `$k${index}: String!`).join(", ");
  const now = new Date(nowMs).toISOString();
  const cutoff = new Date(nowMs - limit.resetHours * 3_600_000).toISOString();
  const count = keys.map((_, index) => `c${index}: verifySearchQuota_updateMany(where: { key: { eq: $k${index} }, windowStartedAt: { gt: $cutoff }, searches: { lt: ${limit.maxSearches * (index ? VERIFY_IP_FACTOR : 1)} } }, data: { searches_update: { inc: 1 } }) @check(expr: "this == 1", message: "NO_TRY_LEFT")`);
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      await dbWrite(`mutation(${definitions}, $cutoff: Timestamp!) @transaction {\n${count.join("\n")}\n}`, { ...variables, cutoff });
      await dropOldCounters(nowMs);
      return;
    } catch (error) {
      if (!failedCheck(error, "NO_TRY_LEFT")) throw error;
    }
    const rows = await readQuotas(keys);
    const rowOf = (key: string | null) => rows.find((row) => row.key === key) ?? null;
    const plan = planQuota(rowOf(ownKey), rowOf(ipKey), limit, nowMs);
    if (!plan.allowed) throw limitReached({ code: "request_limit_reached", message }, limit, plan.resetAt);
    // A counter is missing or its hour is over. Each is started at zero once, whoever comes first, and then counted above.
    for (const key of keys) {
      if (rowOf(key)) {
        await dbWrite(`mutation($key: String!, $cutoff: Timestamp!, $now: Timestamp!) { verifySearchQuota_updateMany(where: { key: { eq: $key }, windowStartedAt: { le: $cutoff } }, data: { searches: 0, windowStartedAt: $now }) }`, { key, cutoff, now });
      } else {
        await dbWrite(`mutation($d: VerifySearchQuota_Data!) { verifySearchQuota_insert(data: $d) }`, { d: { id: newId(), key, searches: 0, windowStartedAt: now } })
          .catch((error: unknown) => { if (!uniqueViolation(error)) throw error; });
      }
    }
  }
  // Others used every try between our read and our count, each time. Refusing is the safe answer.
  throw limitReached({ code: "request_limit_reached", message }, limit, new Date(nowMs + limit.resetHours * 3_600_000).toISOString());
}

async function consumeQuota(limit: VerifyLimit, deviceKey: string, ipKey: string | null, nowMs: number, denied: { code: string; message: string }): Promise<{ remaining: number; resetAt: string; limit: VerifyLimit }> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const keys = ipKey ? [deviceKey, ipKey] : [deviceKey];
    const rows = await readQuotas(keys);
    const byKey = (key: string | null) => rows.find((row) => row.key === key) ?? null;
    const deviceRow = byKey(deviceKey);
    const ipRow = byKey(ipKey);
    const plan = planQuota(deviceRow, ipRow, limit, nowMs);
    if (!plan.allowed) throw limitReached(denied, limit, plan.resetAt);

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
    await dropOldCounters(nowMs);
    return { remaining: plan.remaining, resetAt: plan.resetAt, limit };
  }
  throw new ApiError(503, "verify_unavailable", "Verification is not available right now. Try again later.");
}
