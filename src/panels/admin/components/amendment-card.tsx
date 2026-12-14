import { ArrowRight, Check, FilePenLine, Info, Undo2 } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import type { ReactNode } from "react";
import type { ContractTermsAmendment } from "@/modules/contracts/types";
import { formatDate } from "@/shared/lib/format-date";
import { formatPeso } from "@/shared/lib/money";
import { cn } from "@/shared/lib/utils";
import { TIER_COLORS } from "../dashboard/dashboard-presentation";

/** The fields shared by a terms amendment and a card level change request. */
type AmendmentView = Pick<ContractTermsAmendment, "status" | "approvalReference" | "returnReason" | "priceCentavos" | "schemeLabel" | "reason" | "proposedAt" | "productCode" | "previousProductCode" | "financeReviewRequired" | "financeReviewNote"> & { previousPriceCentavos?: number };

type Tone = { icon: string; chip: string; label: string };

const TONES: Record<ContractTermsAmendment["status"], Tone> = {
  pending_admin: { icon: "tw:bg-warning/15 tw:text-warning", chip: "tw:bg-warning/15 tw:text-warning", label: "Waiting for approval" },
  pending_finance: { icon: "tw:bg-info/15 tw:text-info", chip: "tw:bg-info/15 tw:text-info", label: "Waiting for Finance" },
  confirmed: { icon: "tw:bg-success/15 tw:text-success", chip: "tw:bg-success/15 tw:text-success", label: "Confirmed" },
  returned: { icon: "tw:bg-destructive/15 tw:text-destructive", chip: "tw:bg-destructive/15 tw:text-destructive", label: "Returned" },
};

const STEP_INDEX: Record<ContractTermsAmendment["status"], number> = { pending_admin: 0, pending_finance: 1, confirmed: 3, returned: 0 };

/** One step of the approval path: done, current, returned, or still ahead. */
function Step({ label, state }: { label: string; state: "done" | "current" | "returned" | "ahead" }) {
  return (
    <li className="tw:flex tw:min-w-0 tw:flex-1 tw:items-center tw:gap-2" aria-current={state === "current" ? "step" : undefined}>
      <span
        aria-hidden="true"
        className={cn(
          "tw:flex tw:size-6 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:border-2",
          state === "done" && "tw:border-success tw:bg-success tw:text-white",
          state === "current" && "tw:border-warning tw:bg-warning/15",
          state === "returned" && "tw:border-destructive tw:bg-destructive tw:text-white",
          state === "ahead" && "tw:border-border tw:bg-background",
        )}
      >
        {state === "done" ? <Check className="tw:size-3.5" /> : state === "returned" ? <Undo2 className="tw:size-3.5" /> : state === "current" ? <span className="tw:size-2 tw:rounded-full tw:bg-warning" /> : null}
      </span>
      <span className={cn("tw:truncate tw:text-xs tw:sm:text-sm", state === "ahead" ? "tw:text-muted-foreground" : "tw:font-medium tw:text-foreground")}>{label}</span>
      <span className="tw:sr-only">{state === "done" ? "(done)" : state === "current" ? "(in progress)" : state === "returned" ? "(returned)" : "(not started)"}</span>
    </li>
  );
}

function Fact({ term, children }: { term: string; children: ReactNode }) {
  return (
    <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-1">
      <dt className="tw:text-xs tw:font-medium tw:text-muted-foreground">{term}</dt>
      <dd className="tw:m-0 tw:min-w-0 tw:wrap-break-word tw:text-sm tw:font-medium tw:text-foreground">{children}</dd>
    </div>
  );
}

function Change({ from, to, strong }: { from: string; to: string; strong?: boolean }) {
  return (
    <span className="tw:inline-flex tw:flex-wrap tw:items-center tw:gap-1.5">
      <span className="tw:text-muted-foreground tw:line-through tw:decoration-muted-foreground/50">{from}</span>
      <ArrowRight aria-label="changes to" className="tw:size-3.5 tw:text-muted-foreground" />
      <span className={cn(strong && "tw:rounded-md tw:bg-primary/10 tw:px-1.5 tw:py-0.5 tw:font-semibold tw:text-primary")}>{to}</span>
    </span>
  );
}

const TIER_NAMES: Record<string, string> = { B1: "Bronze", S1: "Silver", G1: "Gold" };

/** Server notes name card levels by code; show the names instead. */
const withTierNames = (text: string) => text.replace(/\b[BSG]1\b/g, (code) => TIER_NAMES[code] ?? code);

/** A card level by its name, in its own metal color (the dot and a darkened text keep it readable). */
function TierName({ code }: { code: string }) {
  const color = TIER_COLORS[code];
  return (
    <span
      className="tw:inline-flex tw:items-center tw:gap-1.5 tw:rounded-full tw:px-2.5 tw:py-0.5 tw:text-sm tw:font-semibold"
      style={color ? { color: `color-mix(in srgb, ${color} 70%, black)`, backgroundColor: `color-mix(in srgb, ${color} 16%, transparent)` } : undefined}
    >
      <span aria-hidden="true" className="tw:size-2 tw:rounded-full" style={{ backgroundColor: color }} />
      {TIER_NAMES[code] ?? code}
    </span>
  );
}

/**
 * The terms amendment panel on the contract page: what changes, where it is in the
 * Administrator â†’ Finance path, and the actions the viewer may take.
 */
export function AmendmentCard({ title, amendment, approver, note, actions }: { title: string; amendment: AmendmentView; approver: string; note?: string; actions?: ReactNode }) {
  const tone = TONES[amendment.status];
  const current = STEP_INDEX[amendment.status];
  const stepState = (index: number) => amendment.status === "returned" && index === 0 ? "returned" : index < current ? "done" : index === current ? "current" : "ahead";
  return (
    <section aria-label={title} className="tw:relative tw:overflow-hidden tw:rounded-2xl tw:border tw:border-border tw:bg-card tw:shadow-xs">
      <div className="tw:flex tw:flex-col tw:gap-5 tw:p-5 tw:sm:p-6">
        <header className="tw:flex tw:flex-wrap tw:items-start tw:gap-3">
          <span aria-hidden="true" className={cn("tw:flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl", tone.icon)}>
            <FilePenLine className="tw:size-5" />
          </span>
          <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-0.5">
            <h2 className="tw:m-0 tw:text-base tw:font-semibold tw:text-foreground">{title}</h2>
            <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Proposed {formatDate(amendment.proposedAt)}</p>
          </div>
          <div className="tw:flex tw:items-center tw:gap-2">
            {amendment.financeReviewRequired && amendment.financeReviewNote ? (
              <Popover>
                <PopoverTrigger
                  openOnHover
                  delay={100}
                  closeDelay={80}
                  aria-label="Finance review note"
                  className="tw:inline-flex tw:size-7 tw:items-center tw:justify-center tw:rounded-full tw:bg-warning/15 tw:text-warning tw:transition-colors tw:hover:bg-warning/25 tw:focus-visible:ring-3 tw:focus-visible:ring-ring/40 tw:focus-visible:outline-none"
                >
                  <Info aria-hidden="true" className="tw:size-4" />
                </PopoverTrigger>
                <PopoverContent role="tooltip" initialFocus={false} finalFocus={false} side="bottom" align="end" sideOffset={6} className="tw:w-max tw:max-w-72 tw:px-2.5 tw:py-1.5 tw:text-xs tw:leading-snug">
                  {withTierNames(amendment.financeReviewNote)}
                </PopoverContent>
              </Popover>
            ) : null}
            <span className={cn("tw:rounded-full tw:px-3 tw:py-1 tw:text-xs tw:font-semibold", tone.chip)}>{tone.label}</span>
          </div>
        </header>

        <ol aria-label="Approval steps" className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-3 tw:rounded-xl tw:bg-muted/50 tw:p-3 tw:sm:flex-row tw:sm:gap-4">
          <Step label={`${approver} approves`} state={stepState(0)} />
          <Step label="Finance confirms" state={stepState(1)} />
          <Step label="New terms apply" state={stepState(2)} />
        </ol>

        <dl className="tw:m-0 tw:grid tw:grid-cols-1 tw:gap-4 tw:sm:grid-cols-2 tw:lg:grid-cols-4">
          {amendment.productCode ? <Fact term="Card level">
            <span className="tw:inline-flex tw:flex-wrap tw:items-center tw:gap-1.5">
              {amendment.previousProductCode ? <TierName code={amendment.previousProductCode} /> : null}
              <ArrowRight aria-label="changes to" className="tw:size-3.5 tw:text-muted-foreground" />
              <TierName code={amendment.productCode} />
            </span>
          </Fact> : null}
          <Fact term="Contract price">{amendment.previousPriceCentavos === undefined ? formatPeso(amendment.priceCentavos) : <Change from={formatPeso(amendment.previousPriceCentavos)} to={formatPeso(amendment.priceCentavos)} strong={!amendment.productCode} />}</Fact>
          <Fact term="Payment plan">{amendment.schemeLabel}</Fact>
          <Fact term="Reason">{amendment.reason}</Fact>
          {amendment.approvalReference ? <Fact term="Signed approval">{amendment.approvalReference}</Fact> : null}
        </dl>

        {amendment.returnReason ? <p className="tw:m-0 tw:rounded-lg tw:border tw:border-destructive/25 tw:bg-destructive/8 tw:px-3 tw:py-2 tw:text-sm tw:text-foreground"><span className="tw:font-semibold">Returned: </span>{amendment.returnReason}</p> : null}

        {note ?<p className="tw:m-0 tw:text-sm tw:text-muted-foreground">{note}</p> : null}

        {/* :empty hides the footer (and its divider) when the viewer has no action to take. */}
        <div className="tw:flex tw:flex-col-reverse tw:gap-2 tw:border-t tw:border-border tw:pt-4 tw:empty:hidden tw:sm:flex-row tw:sm:justify-end">{actions}</div>
      </div>
    </section>
  );
}