import "server-only";
import type { PosUploadInput, PosUploadResult, PosUploadRow } from "@/data/contracts/pos-upload";
import { BUSINESS_AUDIT_ACTIONS } from "@/modules/audit/types";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import { parsePosCsv, POS_DEFAULT, type PosRow } from "@/modules/stay-points/pos-csv";
import type { Actor } from "@/server/auth/actor";
import { requireModuleAction, requireOperation } from "@/server/auth/authorize";
import { listAll } from "@/server/db";
import { loadContract, loadCustomers, loadMembershipSpends, loadMemberships } from "@/server/repositories/records";
import { conflict, invalid, newId, today, transact } from "@/server/services/common";
import { loadSetting } from "@/server/services/vip-work/store";
import { paperNumberTaken } from "@/server/services/payments";
import { insertBill } from "@/server/services/stay-points";

/** The upload stays off on the live site until its columns are checked against a real POS export. */
const uploadEnabled = () => process.env.AFHOMES_POS_UPLOAD_LIVE === "true" || Boolean(process.env.DATA_CONNECT_EMULATOR_HOST);

type Checked = { row: PosUploadRow; membershipId: string; venueId: string };

/** Checks every row against the cards, outlets and bills already recorded. */
async function check(actor: Actor, rows: PosRow[]): Promise<Checked[]> {
  const [memberships, customers, outlets] = await Promise.all([
    loadMemberships(), loadCustomers(), listAll<{ id: string; name: string; status: string }>("outlets", "id name status"),
  ]);
  const checked: Checked[] = [];
  for (const row of rows) {
    const membership = memberships.find((item) => item.cardId?.toUpperCase() === row.vipNumber);
    const contract = membership ? (await loadContract(membership.contractId))?.contract : undefined;
    const visible = membership && contract && canSeeContractRecord(actor.identity, contract) ? membership : null;
    const venue = outlets.find((item) => item.status === "active" && item.name.trim().toLowerCase() === row.outlet.toLowerCase());
    let error = row.error;
    if (!error && !visible) error = "No VIP card has this number.";
    else if (!error && visible!.status !== "active") error = "The card is not active.";
    else if (!error && visible!.cardState?.stopped) error = "This card is stopped.";
    else if (!error && !venue) error = "No active outlet has this name.";
    else if (!error && row.holder === "supplementary" && !contract!.benefits?.supplementaryHolders) error = "This card has no extra cardholder.";
    // shortcut: one receipt lookup per row (at most 500); load the used numbers once if uploads get slow.
    if (!error && await paperNumberTaken(row.receiptNo)) error = "This receipt number is already recorded.";
    // A typed bill may carry a system number instead of the POS one, so the same card, day, outlet and amount also counts.
    if (!error && (await loadMembershipSpends(visible!.id)).spends.some((bill) => bill.status !== "voided" && bill.date === row.date
      && bill.venueId === venue!.id && bill.grossCentavos === row.grossCentavos)) {
      error = "A bill with this date, outlet and amount is already entered.";
    }
    checked.push({
      membershipId: visible?.id ?? "", venueId: venue?.id ?? "",
      row: {
        ...row, error,
        customerName: visible ? customers.find((item) => item.id === visible.customerId)?.displayName ?? "Unknown customer" : null,
        countedCentavos: error ? 0 : row.grossCentavos - row.excludedCentavos - row.pointsCentavos,
      },
    });
  }
  return checked;
}

/** Preview, then save the good rows as submitted bills. Each still needs the usual approval before it counts. */
export async function uploadPosFile(actor: Actor, input: PosUploadInput): Promise<PosUploadResult> {
  requireOperation(actor, "vip.pos.upload");
  requireModuleAction(actor, "stay-points", "create");
  if (!uploadEnabled()) throw conflict("pos_upload_off", "The POS upload is not switched on yet.");
  const { dateFormat } = (await loadSetting("pos", POS_DEFAULT)).value;
  let parsed: PosRow[];
  try {
    parsed = parsePosCsv(input.csv, today(), dateFormat);
  } catch (error) {
    throw invalid((error as Error).message, { csv: (error as Error).message });
  }
  const checked = await check(actor, parsed);
  if (!input.save) return { rows: checked.map((item) => item.row), saved: 0 };
  let saved = 0;
  for (const { row, membershipId, venueId } of checked) {
    if (row.error) continue;
    try {
      await insertBill(actor, {
        membershipId, venueId, date: row.date, holder: row.holder, reference: row.receiptNo,
        grossCentavos: row.grossCentavos, excludedCentavos: row.excludedCentavos + row.pointsCentavos,
        description: `POS upload ${input.fileName}${row.pointsCentavos ? `; paid with points ${(row.pointsCentavos / 100).toFixed(2)}` : ""}`,
      });
      saved += 1;
    } catch (error) {
      // Someone recorded the same receipt between the check and the save.
      if ((error as { code?: string }).code !== "duplicate_number") throw error;
      Object.assign(row, { error: "This receipt number is already recorded.", countedCentavos: 0 });
    }
  }
  await transact(actor, {
    variableDefinitions: "", fields: "", variables: {},
    audit: [{ action: BUSINESS_AUDIT_ACTIONS.POS_BILLS_UPLOADED, entityType: "resort-spend", entityId: newId(), details: { module: "stay-points", displayReference: input.fileName, newValue: `${saved} of ${checked.length} rows saved` } }],
  });
  return { rows: checked.map((item) => item.row), saved };
}
