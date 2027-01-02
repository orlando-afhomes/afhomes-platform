import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import type { Actor } from "@/server/auth/actor";
import { requireOperation } from "@/server/auth/authorize";
import { loadAccount } from "@/server/repositories/organization";
import { loadContract, loadContractsOfCustomer, loadCustomer, loadMembersFull, loadPaymentsOfContract, loadSaleForContract } from "@/server/repositories/records";
import { loadPaymentSchemes, loadProducts } from "@/server/repositories/catalog";
import { getCustomerView } from "@/server/services/views";
import { conflict, notFound } from "@/server/services/common";
import { recordAudit } from "@/server/audit";
import { auditActorClass } from "@/modules/audit/event-access";
import { activeRoles } from "@/modules/identity/active-roles";
import { canSeeContractRecord } from "@/modules/identity/record-scope";
import { manilaToday } from "@/modules/accreditation/dates";
import { grantCitizenship, grantPrintBlockReason, printCustomerData, supportedPrintTier, templateKeyFor, type PrintDocumentInput, type SaleContacts } from "@/modules/contracts/print-data";
import { renderVipDocument, type PrintSources } from "@/modules/contracts/print-pdf";
import { preferOpenContract } from "@/modules/contracts/rules";
import type { Contract } from "@/modules/contracts/types";
import type { CustomerDraftInput } from "@/modules/customers/types";
import { displayPriceFor } from "@/modules/vip/pricing";

const templatesDir = join(process.cwd(), "src", "server", "print-templates");
const fontsDir = join(process.cwd(), "node_modules", "@fontsource", "noto-sans", "files");
const read = async (path: string) => Uint8Array.from(await readFile(path)).buffer;
const fonts = (weight: 400 | 700) => Promise.all(["latin", "latin-ext"].map((subset) => read(join(fontsDir, `noto-sans-${subset}-${weight}-normal.woff`))));
const sources: PrintSources = {
  template: (key) => read(join(templatesDir, `${key}.pdf`)),
  brand: (band) => read(join(templatesDir, `brand-${band}.jpg`)),
  bankLogo: (key) => read(join(templatesDir, `bank-${key}.png`)),
  fonts: () => fonts(400),
  boldFonts: () => fonts(700),
};

async function scopedCustomer(actor: Actor, id: string) {
  const customer = await getCustomerView(actor, id);
  if (customer.restricted) throw notFound("Customer");
  return customer;
}

async function printContacts(sellerId?: string | null, referrerId?: string | null, genealogy?: Contract["genealogy"]): Promise<SaleContacts> {
  const members = await loadMembersFull();
  const team = [...(genealogy ?? [])];
  if (!genealogy) {
    const seen = new Set<string>();
    let current = members.find((member) => member.id === sellerId);
    while (current && !seen.has(current.id)) {
      seen.add(current.id);
      team.push({ memberId: current.id, displayName: current.displayName, designation: current.designation });
      const parent = current.parentId;
      current = members.find((member) => member.id === parent);
    }
  }
  const referrer = members.find((member) => member.id === referrerId);
  return {
    director: team.find((entry) => entry.designation === "SVD")?.displayName,
    seniorManager: team.find((entry) => entry.designation === "SSM")?.displayName,
    manager: team.find((entry) => entry.designation === "SM")?.displayName,
    referrer: referrer?.displayName,
    referrerPhone: referrer?.sellerProfile?.mobileNumber,
    referrerEmail: referrer?.sellerProfile?.email,
  };
}

async function auditedCopy(actor: Actor, entityType: "customer" | "contract", entityId: string, input: PrintDocumentInput) {
  const result = await renderVipDocument(input, sources);
  await recordAudit({
    actorUserId: actor.userId, actorClass: auditActorClass(activeRoles(actor.identity)),
    action: "VIP_DOCUMENT_PREPARED", entityType, entityId,
    details: { kind: input.kind, draft: input.kind === "application" ? !input.vipNumber : !input.contract.vipNumber },
  });
  return result;
}

export async function savedVipDocument(actor: Actor, id: string, kind: PrintDocumentInput["kind"], contractId?: string) {
  requireOperation(actor, kind === "finance" ? "finance.verify" : "vip-documents.print");
  const date = manilaToday();
  if (kind === "application") {
    const customer = await scopedCustomer(actor, id);
    const contracts = (await loadContractsOfCustomer(id)).filter((item) => canSeeContractRecord(actor.identity, item));
    const contract = contractId ? contracts.find((item) => item.id === contractId) : contracts.reduce<Contract | undefined>(preferOpenContract, undefined);
    if (contractId && !contract) throw notFound("Contract");
    const tierCode = contract?.productCode ?? customer.vipPlan;
    if (!tierCode || !supportedPrintTier(tierCode)) throw conflict("print_unavailable", "No application form matches this card level.");
    let priceCentavos = contract?.priceCentavos;
    let schemeLabel = contract?.schemeLabel;
    if (!contract) {
      const [schemes, products] = await Promise.all([loadPaymentSchemes(), loadProducts()]);
      const product = products.find((item) => item.code === tierCode);
      const scheme = schemes.find((item) => item.id === customer.paymentSchemeId);
      if (product && scheme) {
        priceCentavos = displayPriceFor(product, scheme);
        schemeLabel = scheme.label;
      }
    }
    if (priceCentavos == null || !schemeLabel) throw conflict("print_unavailable", "The application needs recorded pricing and payment terms.");
    const contacts = await printContacts(contract?.sellerMemberId ?? customer.ownerMemberId, contract?.referrerMemberId ?? customer.referrerMemberId ?? customer.recommenderMemberId, contract?.genealogy);
    return auditedCopy(actor, "customer", id, { kind, customer: printCustomerData(customer), tierCode, schemeLabel, priceCentavos, vipNumber: contract?.vipNumber, contacts, date });
  }
  const found = await loadContract(id);
  if (!found || !canSeeContractRecord(actor.identity, found.contract)) throw notFound("Contract");
  const { contract } = found;
  const sale = await loadSaleForContract(id);
  const payments = await loadPaymentsOfContract(id, sale?.sale.id ?? null);
  if (kind === "finance") {
    if (!payments.some((payment) => payment.status === "verified")) throw conflict("print_unavailable", "A verified payment is required for a summary.");
    const customer = await loadCustomer(contract.customerId);
    return renderVipDocument({ kind, contract, payments, customerName: customer?.displayName ?? "Unknown customer", date }, sources);
  }
  if (kind === "grant") {
    const reason = grantPrintBlockReason(contract, payments);
    if (reason) throw conflict("grant_not_ready", reason);
  }
  if (kind === "reservation" && (!templateKeyFor(kind, contract) || !contract.schedule.length || contract.priceCentavos <= 0 || contract.status === "cancelled" || contract.replacedByContractId)) {
    throw conflict("print_unavailable", "No Reservation Agreement is available for this contract.");
  }
  const customer = await scopedCustomer(actor, contract.customerId);
  const citizenship = kind === "grant" ? grantCitizenship(customer) : null;
  if (citizenship?.block) throw conflict("grant_citizenship", citizenship.text);
  const verifiedBy = [...new Set(payments.filter((item) => item.purpose === "reservation" && item.verifiedBy).map((item) => item.verifiedBy!))];
  const [contacts, verifiers] = await Promise.all([
    printContacts(contract.sellerMemberId, sale?.sale.referrerMemberId, contract.genealogy),
    kind === "reservation" ? Promise.all(verifiedBy.map(async (userId) => [userId, (await loadAccount(userId))?.displayName] as const)) : [],
  ]);
  const names = new Map(verifiers);
  return auditedCopy(actor, "contract", id, { kind, contract, customer: printCustomerData(customer), contacts, payments: payments.map((item) => ({ ...item, verifierName: item.verifiedBy ? names.get(item.verifiedBy) : null })), date });
}

export async function draftVipApplication(actor: Actor, draft: { customerId?: string; customer: CustomerDraftInput; tierCode: string; priceCentavos: number; schemeLabel: string }) {
  requireOperation(actor, "vip-documents.print");
  const saved = draft.customerId ? await scopedCustomer(actor, draft.customerId) : null;
  const { customer, tierCode, priceCentavos, schemeLabel } = draft;
  if (!supportedPrintTier(tierCode)) throw conflict("print_unavailable", "No application form matches this card level.");
  const contacts = saved ? await printContacts(saved.ownerMemberId, saved.referrerMemberId ?? saved.recommenderMemberId) : {};
  return renderVipDocument({ kind: "application", customer: printCustomerData({ ...customer, displayName: customer.displayName ?? "" }), tierCode, priceCentavos, schemeLabel, contacts, date: manilaToday() }, sources);
}

