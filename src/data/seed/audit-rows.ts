import { auditActorClass } from "@/modules/audit/event-access";
import { activeRoles } from "@/modules/identity/active-roles";
import type { buildSampleSeed } from "./sample";

type HistoryEvent = { event: string; at: string; actorId: string };
type SampleRecord = { id: string; history?: readonly HistoryEvent[] };

/**
 * One audit entry per seeded history event, as the server writes them for real actions. Without
 * these the dashboard (record history) shows work that Activity and Audit Logs do not have.
 * `entityId` and `actorId` are sample ids; the seeder maps them to database ids.
 */
export function sampleAuditRows(seed: ReturnType<typeof buildSampleSeed>) {
  const rows = <T extends SampleRecord>(entityType: string, module: string, records: readonly T[], reference: (record: T) => string | null | undefined) =>
    records.flatMap((record) => (record.history ?? []).map((event) => {
      const identity = seed.identities.find((row) => row.id === event.actorId);
      return {
        action: event.event,
        entityType,
        entityId: record.id,
        actorId: event.actorId,
        actorClass: auditActorClass(identity ? activeRoles(identity) : null),
        occurredAt: event.at,
        details: { module, displayReference: reference(record) ?? undefined },
      };
    }));
  return [
    ...rows("contract", "contracts", seed.contracts ?? [], (contract) => contract.vipNumber ?? contract.raNumber),
    ...rows("payment", "finance", seed.payments ?? [], (payment) => payment.referenceNo),
    ...rows("membership", "membership", seed.memberships, (membership) => membership.cardId),
  ];
}
