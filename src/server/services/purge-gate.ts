import "server-only";
import { ApiError } from "@/server/api/errors";
import { transact } from "@/server/services/common";

// A new key keeps the retired switch's saved value from enabling this one.
export const PURGE_SETTINGS_KEY = "permanent-delete";
export const purgeDisabled = () => new ApiError(403, "testing_mode_off", "Permanent delete is off. Turn it on in Settings first.");

export function guardedPurge(input: Parameters<typeof transact>[1]): Parameters<typeof transact>[1] {
  return {
    ...input,
    // Update the same row as the switch so its OFF write and the purge cannot pass each other.
    fields: `purgeGate: purgeSettings_updateMany(where: { key: { eq: "${PURGE_SETTINGS_KEY}" }, testingMode: { eq: true } }, data: { testingMode: true }) @check(expr: "this == 1", message: "PURGE_OFF")\n${input.fields}`,
    markers: { ...input.markers, PURGE_OFF: purgeDisabled() },
  };
}
