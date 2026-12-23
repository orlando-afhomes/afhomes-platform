import { useState } from "react";
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { manilaToday } from "@/shared/lib/dates";
import { AttributionSection } from "./customer-sections";
import { toDraft, type CustomerDraft } from "./customer-draft";

afterEach(cleanup);

function Harness({ draft: initial, office = true }: { draft: CustomerDraft; office?: boolean }) {
  const [draft, setDraft] = useState(initial);
  const set = <K extends keyof CustomerDraft>(key: K, value: CustomerDraft[K]) => setDraft((current) => ({ ...current, [key]: value }));
  return <AttributionSection draft={draft} set={set} errors={{}} members={[
    { id: "m1", displayName: "Lucia Sample Torres", designation: "OST", branchId: "branch-a", status: "active" },
  ] as never} nextCustomerNumber={null} pendingOstIds={new Set()} office={office} />;
}

it("fills the referral form date with today when the seller is also the referrer", () => {
  const draft = { ...toDraft(), ownerMemberId: "m1", referrerMemberId: "m1", recommenderMemberId: "m1" };
  render(<Harness draft={draft} />);
  expect(screen.getByLabelText(/Referral form date/i)).toHaveValue(manilaToday());
});

it("keeps a referral form date the Clerk already entered", () => {
  const draft = { ...toDraft(), ownerMemberId: "m1", referrerMemberId: "m1", recommenderMemberId: "m1", referralDate: "2026-12-01" };
  render(<Harness draft={draft} />);
  expect(screen.getByLabelText(/Referral form date/i)).toHaveValue("2026-12-01");
});

it("tells a seller that the office records a referrer from another team, and keeps one already recorded", () => {
  render(<Harness office={false} draft={{ ...toDraft(), referrerMemberId: "other-team", recommenderMemberId: "other-team" }} />);
  expect(screen.getByRole("combobox", { name: /referrer/i })).toHaveValue("Recorded by the office");
  expect(document.body.textContent).toContain("The office records a referrer from another team.");
  expect(document.body.textContent).not.toContain("May be from another team");
});
