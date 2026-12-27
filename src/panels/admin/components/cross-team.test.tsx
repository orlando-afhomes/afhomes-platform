import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { IgpRegister } from "@/data/contracts/igp-repository";
import type { Customer } from "@/modules/customers/types";
import { VipCommissionCorrectionDialog } from "../pages/sales-page";
import { toDraft } from "./customer-draft";
import { AttributionSection } from "./customer-sections";
import { IgpSaleDialog } from "./igp-dialogs";
import { PrepareContractDialog } from "./prepare-dialog";

/** The rulebook lets the referrer sit under another SVD (owner decision 2026-12-23). */
const members = vi.hoisted(() => [
  { id: "ost-a", displayName: "Lucia Team-A", designation: "OST", branchId: "branch-a", status: "active" },
  { id: "ost-b", displayName: "Nico Team-B", designation: "OST", branchId: "branch-b", status: "active" },
]);

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/data/queries", () => ({ useMembers: () => ({ data: members }), useEffectiveModuleIds: () => new Set(), usePurgeSettings: () => ({}) }));
vi.mock("@/data/business-queries", () => ({
  useVipProducts: () => ({ data: [] }),
  usePaymentSchemes: () => ({ data: [] }),
  usePrepareContract: () => ({ mutateAsync: vi.fn(), isPending: false }),
  useCorrectVipCommission: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));
vi.mock("@/data/igp-queries", () => ({ useIgpAction: () => ({ mutateAsync: vi.fn(), isPending: false }) }));
vi.mock("@/data/igp-catalog", () => ({ useIgpCatalog: () => ({ data: undefined, isLoading: false }) }));
vi.mock("./use-href", () => ({ useContractHref: () => () => "/" }));

afterEach(cleanup);

const field = (name: RegExp) => screen.getByRole("combobox", { name });

/** Picks the Team-A seller, then the Team-B referrer, and expects both to stay. */
async function pickAcrossTeams(seller: RegExp | null, referrer: RegExp) {
  const user = userEvent.setup();
  if (seller) {
    await user.click(field(seller));
    await user.click(await screen.findByRole("option", { name: /Lucia Team-A/ }));
  }
  await user.click(field(referrer));
  await user.click(await screen.findByRole("option", { name: /Nico Team-B/ }));
  expect((field(referrer) as HTMLInputElement).value).toMatch(/Nico Team-B/);
  if (seller) expect((field(seller) as HTMLInputElement).value).toMatch(/Lucia Team-A/);
}

describe("a referrer from another team", () => {
  it("can be chosen on the customer application", async () => {
    function Harness() {
      const [draft, setDraft] = useState(toDraft());
      return <AttributionSection draft={draft} set={(key, value) => setDraft((current) => ({ ...current, [key]: value }))} errors={{}} members={members as never} nextCustomerNumber={null} pendingOstIds={new Set()} office />;
    }
    render(<Harness />);
    await pickAcrossTeams(/closing seller/i, /referrer/i);
  });

  it("can be chosen on a repeat purchase contract", async () => {
    render(<PrepareContractDialog customer={{ id: "c1", displayName: "Ana" } as Customer} open onClose={vi.fn()} repeatPurchase />);
    await pickAcrossTeams(/closing seller/i, /referrer/i);
  });

  it("can be chosen on a new property sale", async () => {
    const register = {
      sellers: members.map((member) => ({ value: member.id, label: member.displayName, designation: member.designation, branchId: member.branchId })),
      accreditations: members.map((member) => ({ memberId: member.id })),
      buyers: [],
    } as unknown as IgpRegister;
    render(<IgpSaleDialog register={register} mode="record" onClose={vi.fn()} />);
    await pickAcrossTeams(/closing seller/i, /referrer/i);
  });

  it("can be chosen when correcting a VIP commission", async () => {
    render(<VipCommissionCorrectionDialog sale={{ id: "s1", customerName: "Ana", sellerMemberId: "ost-a" } as never} canApprove={false} onClose={vi.fn()} />);
    await pickAcrossTeams(null, /referrer/i);
  });
});
