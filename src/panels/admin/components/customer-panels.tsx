/**
 * Customer detail record panels (redesign reference: docs/ui-redesign/customer-detail.png).
 *
 * Presentational components only: every value is passed in as props and the
 * parent page resolves permissions, projections, and restricted views before
 * rendering. Restricted mode is handled by the parent (it passes "—" or omits
 * sections); these components render exactly what they receive.
 *
 * Companion stylesheet: customer-panels.css (imported at the owning
 * route by the main agent). All custom classes are namespaced
 * `customer-detail__*`; layout utilities use the `tw:` prefix and every color
 * resolves to a design token. No animations, so reduced-motion is safe.
 */
import Link from "next/link";
import { maskGovIdNumber } from "@/shared/forms";
import {
  BadgeCheck,
  Briefcase,
  CalendarDays,
  Check,
  ChevronRight,
  Clock3,
  Coins,
  CreditCard,
  Crown,
  FilePlus,
  FileText,
  History,
  Link2,
  Mail,
  MapPin,
  Phone,
  Send,
  Share2,
  ShieldAlert,
  ShoppingCart,
  Upload,
  User,
  XCircle,
  type LucideIcon,
} from "lucide-react";
import type { Customer } from "@/modules/customers/types";
import { formatDate } from "@/shared/lib/format-date";
import { cn } from "@/shared/lib/utils";
import { Money } from "@/shared/components/modern/money";
import { InfoNote, LABEL_COLON } from "@/shared/components/modern/detail-list";
import { ErrorState } from "@/shared/components/modern/error-state";
import { ImagePreview } from "@/shared/components/modern/image-preview";
import { Avatar, AvatarFallback, AvatarImage } from "@/shared/ui/avatar";
import { buttonVariants } from "@/shared/ui/button";
import { StatusBadge, ToneBadge, toneClass, type BadgeTone } from "@/shared/components/modern/status-badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/shared/ui/card";

/** Asia/Manila timestamp such as "Sep 29, 2026, 10:24 AM". Raw value on parse failure. */
export function formatManilaDateTime(value: string): string {
  const time = Date.parse(value);
  if (!Number.isFinite(time)) return value;
  return new Date(time).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

function isStepDone(status: string | null | undefined): boolean {
  if (status == null) return false;
  const normalized = status.trim().toLowerCase();
  return normalized !== "" && normalized !== "pending";
}

function CardHeading({ icon: Icon, title, action }: { icon: LucideIcon; title: string; action?: React.ReactNode }) {
  return (
    <CardHeader className="tw:flex-row tw:items-center tw:justify-between tw:gap-2">
      <span className="tw:flex tw:min-w-0 tw:items-center tw:gap-2">
        <Icon aria-hidden="true" className="tw:size-5 tw:shrink-0 tw:text-primary" />
        <CardTitle>{title}</CardTitle>
      </span>
      {action}
    </CardHeader>
  );
}

function Fact({
  icon: Icon,
  term,
  children,
}: {
  icon: LucideIcon;
  term: string;
  children: React.ReactNode;
}) {
  return (
    <div className="customer-detail__fact tw:flex tw:items-start tw:gap-3">
      <span aria-hidden="true" className="customer-detail__fact-icon tw:flex tw:size-9 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl">
        <Icon className="tw:size-4.5" />
      </span>
      <div className="tw:min-w-0 tw:flex-1">
        <dt className="tw:text-xs tw:font-medium tw:text-muted-foreground">{term}</dt>
        <dd className="tw:m-0 tw:mt-0.5 tw:wrap-break-word tw:text-sm tw:font-semibold tw:text-foreground">{children}</dd>
      </div>
    </div>
  );
}

function FactList({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="customer-detail__group tw:flex tw:min-w-0 tw:flex-col tw:gap-4">
      <h3 className="customer-detail__group-title tw:m-0 tw:text-xs tw:font-bold tw:tracking-wider tw:text-primary tw:uppercase">{label}</h3>
      <dl className="tw:m-0 tw:flex tw:flex-col tw:gap-4">{children}</dl>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* CustomerInfoCard                                                    */
/* ------------------------------------------------------------------ */

export function CustomerInfoCard({
  customer,
  vipPlanName,
  ownerName,
  recommenderName,
  referralReference,
  action,
}: {
  customer: Customer;
  vipPlanName: string | null;
  /** Pre-resolved closing seller display name (parent substitutes "—" when withheld). */
  ownerName: string;
  /** Pre-resolved referrer display name (parent substitutes "—" when withheld). */
  recommenderName: string;
  /** Dated referral reference, shown only when recorded. */
  referralReference?: string | null;
  /** Optional heading action, e.g. printing the application form. */
  action?: React.ReactNode;
}) {
  const addressLines = customer.address
    ? [
        customer.address.street,
        [customer.address.barangay, customer.address.city, customer.address.province].filter(Boolean).join(", "),
      ].filter((line) => line.trim() !== "")
    : [];
  return (
    <Card className="customer-detail__card tw:rounded-2xl">
      <CardHeading icon={User} title="Customer Information" action={action} />
      <CardContent>
        {customer.profilePhoto ? (
          <div className="tw:mb-4 tw:flex tw:items-center tw:gap-3">
            <Avatar className="tw:size-16 tw:text-lg">
              <AvatarImage src={customer.profilePhoto.dataUrl} alt={`Profile picture of ${customer.displayName}`} />
              <AvatarFallback>{customer.displayName.slice(0, 2).toUpperCase()}</AvatarFallback>
            </Avatar>
            <span className="tw:text-sm tw:text-muted-foreground">Profile picture uploaded by the customer</span>
          </div>
        ) : null}
        <div className="customer-detail__facts tw:grid tw:grid-cols-1 tw:gap-8 tw:md:grid-cols-2 tw:xl:grid-cols-3">
          <FactList label="Contact">
            <Fact icon={Phone} term="Mobile">
              {customer.mobileNumber ?? "—"}
            </Fact>
            <Fact icon={Mail} term="Email">
              {customer.email ?? "—"}
            </Fact>
            <Fact icon={MapPin} term="Address">
              {addressLines.length > 0 ? (
                <span>
                  {addressLines.map((line) => (
                    <span key={line} className="tw:block">
                      {line}
                    </span>
                  ))}
                </span>
              ) : (
                "—"
              )}
            </Fact>
          </FactList>
          <FactList label="Identity">
            <Fact icon={CalendarDays} term="Date of Birth">
              {formatDate(customer.dateOfBirth)}
            </Fact>
            <Fact icon={BadgeCheck} term="Government ID">
              <span className="tw:flex tw:flex-col tw:gap-2">
                <span>
                  {[customer.governmentIdType, customer.governmentIdNumber ? maskGovIdNumber(customer.governmentIdNumber) : null].filter(Boolean).join(" · ") || "—"}
                </span>
                {customer.governmentIdImage ? (
                  <ImagePreview
                    src={customer.governmentIdImage.dataUrl}
                    fileName={customer.governmentIdImage.fileName}
                    label="Government ID image"
                  />
                ) : null}
              </span>
            </Fact>
            {customer.supplementaryHolder?.governmentIdImage ? (
              <Fact icon={BadgeCheck} term="Extra cardholder ID">
                <ImagePreview
                  src={customer.supplementaryHolder.governmentIdImage.dataUrl}
                  fileName={customer.supplementaryHolder.governmentIdImage.fileName}
                  label="Extra cardholder Government ID image"
                />
              </Fact>
            ) : null}
          </FactList>
          <FactList label="Sales">
            <Fact icon={Crown} term="VIP Plan">
              {vipPlanName ? <ToneBadge tone="success">{vipPlanName}</ToneBadge> : "—"}
            </Fact>
            <Fact icon={Share2} term="Channel">
              {customer.acquisitionChannel ?? "—"}
            </Fact>
            <Fact icon={User} term="Referrer">
              {recommenderName}
            </Fact>
            {referralReference ? (
              <Fact icon={Share2} term="Referral reference">
                {referralReference}
              </Fact>
            ) : null}
            <Fact icon={Briefcase} term="Closing seller">
              {ownerName}
            </Fact>
          </FactList>
        </div>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* CustomerProgressCard                                                */
/* ------------------------------------------------------------------ */

function ProgressStep({
  done,
  title,
  date,
  pill,
  last,
}: {
  done: boolean;
  title: string;
  date?: string;
  pill?: React.ReactNode;
  last?: boolean;
}) {
  return (
    <li className="customer-detail__step tw:flex tw:gap-3">
      <span aria-hidden="true" className="tw:flex tw:flex-col tw:items-center">
        <span
          className={cn(
            "tw:flex tw:size-6 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-full tw:border-2",
            done ? "tw:border-success tw:bg-success tw:text-white" : "tw:border-border tw:bg-card",
          )}
        >
          {done ? <Check className="tw:size-3.5" strokeWidth={3} /> : null}
        </span>
        {last ? null : <span className="customer-detail__rail tw:min-h-6 tw:flex-1" />}
      </span>
      <span className="tw:min-w-0 tw:flex-1 tw:pb-5 tw:last:pb-0">
        <span className="tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-2">
          <span className="tw:text-sm tw:font-semibold tw:text-foreground">{title}</span>
          {pill}
        </span>
        {date ? <span className="tw:mt-0.5 tw:block tw:text-xs tw:text-muted-foreground">{date}</span> : null}
      </span>
    </li>
  );
}

export function CustomerProgressCard({
  submittedAt,
  contractStatus,
  membershipStatus,
}: {
  submittedAt: string | null | undefined;
  /** Null (or "pending") renders the amber Pending pill; any other value renders Done. */
  contractStatus: string | null;
  /** Null (or "pending") renders the amber Pending pill; any other value renders Done. */
  membershipStatus: string | null;
}) {
  const contractDone = isStepDone(contractStatus);
  const membershipDone = isStepDone(membershipStatus);
  return (
    <Card className="customer-detail__card tw:rounded-2xl">
      <CardHeading icon={BadgeCheck} title="Customer Progress" />
      <CardContent>
        <ol className="tw:m-0 tw:list-none tw:p-0">
          <ProgressStep done title="Application Submitted" date={formatDate(submittedAt ?? undefined)} />
          <ProgressStep
            done={contractDone}
            title="Contract Finalization"
            pill={contractDone ? <ToneBadge tone="success">Done</ToneBadge> : <ToneBadge tone="warning">Pending</ToneBadge>}
          />
          <ProgressStep
            done={membershipDone}
            last
            title="Membership Activation"
            pill={membershipDone ? <ToneBadge tone="success">Done</ToneBadge> : <ToneBadge tone="warning">Pending</ToneBadge>}
          />
        </ol>
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* LinkedRecordsCard                                                   */
/* ------------------------------------------------------------------ */

/** The green "Linked" badge only appears when there is a real record to point at. */
const isMissingValue = (value: string) => value.trim() === "" || value.trim() === "—";
function LinkedBadge({ value }: { value: string }) {
  return isMissingValue(value) ? null : <ToneBadge tone="success">Linked</ToneBadge>;
}

export type LinkedRecordTab = "contract" | "sales" | "membership";

function LinkedRow({ icon: Icon, title, value, onOpen }: { icon: LucideIcon; title: string; value: string; onOpen: () => void }) {
  return (
    <li className="customer-detail__linked-row">
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Open ${title}`}
        className="tw:flex tw:min-h-14 tw:w-full tw:cursor-pointer tw:items-center tw:gap-3 tw:rounded-lg tw:px-2 tw:py-3 tw:text-left tw:transition-colors tw:hover:bg-muted/60 tw:focus-visible:ring-3 tw:focus-visible:ring-ring/40 tw:focus-visible:outline-none"
      >
        <Icon aria-hidden="true" className="tw:size-5 tw:shrink-0 tw:text-primary" />
        <span className="tw:w-32 tw:shrink-0 tw:text-sm tw:font-semibold tw:text-foreground">{title}</span>
        <span className="tw:min-w-0 tw:flex-1 tw:truncate tw:text-sm tw:text-muted-foreground">{value}</span>
        <LinkedBadge value={value} />
        <ChevronRight aria-hidden="true" className="tw:size-4 tw:shrink-0 tw:text-muted-foreground" />
      </button>
    </li>
  );
}

/** Each row opens the matching tab of this customer, whether or not a record exists yet (the tab then says what is missing). */
export function LinkedRecordsCard({
  contractLabel,
  saleLabel,
  membershipLabel,
  saleValueCentavos,
  showSaleValue,
  onOpen,
}: {
  contractLabel: string;
  saleLabel: string;
  membershipLabel: string;
  /** Integer centavos; Money never receives floating-point amounts. */
  saleValueCentavos: number | null;
  /** Parent hides the value for viewers without finance visibility. */
  showSaleValue: boolean;
  onOpen: (tab: LinkedRecordTab) => void;
}) {
  return (
    <Card className="customer-detail__card tw:rounded-2xl">
      <CardHeading icon={Link2} title="Linked Records" />
      <CardContent>
        <CardDescription className="tw:-mt-2">Contract, sale and membership connected to this customer. Select one to open it.</CardDescription>
        <ul className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:p-0">
          <LinkedRow icon={FileText} title="Contract" value={contractLabel} onOpen={() => onOpen("contract")} />
          <LinkedRow icon={ShoppingCart} title="Sale" value={saleLabel} onOpen={() => onOpen("sales")} />
          <LinkedRow icon={Crown} title="VIP Membership" value={membershipLabel} onOpen={() => onOpen("membership")} />
        </ul>
        {showSaleValue && saleValueCentavos != null ? (
          <p className="customer-detail__valuebar tw:m-0 tw:mt-1 tw:flex tw:items-center tw:gap-2 tw:rounded-xl tw:px-4 tw:py-3">
            <Coins aria-hidden="true" className="tw:size-5 tw:shrink-0 tw:text-primary" />
            <span className="tw:text-sm tw:font-semibold tw:text-foreground">Sale Value</span>
            <Money value={saleValueCentavos} className="tw:text-base tw:font-bold tw:text-primary" />
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* RecentActivityCard                                                  */
/* ------------------------------------------------------------------ */

export type CustomerDetailActivity = {
  id: string;
  label: string;
  /** ISO timestamp; rendered as an Asia/Manila date and time. */
  timestamp: string;
};

export function RecentActivityCard({
  items,
  viewAllHref,
  onViewAll,
}: {
  items: readonly CustomerDetailActivity[];
  viewAllHref?: string;
  onViewAll?: () => void;
}) {
  const action = onViewAll ? (
    <button
      type="button"
      onClick={onViewAll}
      className="tw:inline-flex tw:min-h-8 tw:items-center tw:gap-0.5 tw:text-sm tw:font-semibold tw:text-primary tw:underline-offset-4 tw:hover:underline"
    >
      View All
      <ChevronRight aria-hidden="true" className="tw:size-4" />
    </button>
  ) : viewAllHref ? (
    <Link
      href={viewAllHref}
      className="tw:inline-flex tw:min-h-8 tw:items-center tw:gap-0.5 tw:text-sm tw:font-semibold tw:text-primary tw:underline-offset-4 tw:hover:underline"
    >
      View All
      <ChevronRight aria-hidden="true" className="tw:size-4" />
    </Link>
  ) : undefined;
  return (
    <Card className="customer-detail__card tw:rounded-2xl">
      <CardHeading
        icon={Clock3}
        title="Recent Activity"
        action={action}
      />
      <CardContent>
        {items.length === 0 ? (
          <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">No recent activity.</p>
        ) : (
          <ul className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:p-0">
            {items.map((item, index) => (
              <li key={item.id} className="customer-detail__activity tw:flex tw:gap-3">
                <span aria-hidden="true" className="tw:flex tw:flex-col tw:items-center">
                  <span
                    className={cn(
                      "tw:mt-1.5 tw:size-2.5 tw:shrink-0 tw:rounded-full",
                      index === 0 ? "tw:bg-success" : "tw:bg-border",
                    )}
                  />
                  {index === items.length - 1 ? null : <span className="customer-detail__rail tw:min-h-4 tw:flex-1" />}
                </span>
                <span className="tw:min-w-0 tw:flex-1 tw:pb-4 tw:last:pb-0">
                  <span className="tw:block tw:text-sm tw:font-medium tw:text-foreground">{item.label}</span>
                  <time dateTime={item.timestamp} className="tw:mt-0.5 tw:block tw:text-xs tw:text-muted-foreground">
                    {formatManilaDateTime(item.timestamp)}
                  </time>
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/* ------------------------------------------------------------------ */
/* Tab panels                                                          */
/* ------------------------------------------------------------------ */

export type CustomerDetailFact = {
  label: string;
  value: string;
  /** Optional icon shown in a tinted tile so facts scan like the customer info groups. */
  icon?: LucideIcon;
};

function TabPanelShell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className="customer-detail__card tw:rounded-2xl tw:border tw:p-5 tw:sm:p-6">
      {children}
    </section>
  );
}

export type CustomerTabSummary = { title: string; status: string | null };

/** The record's name as a heading with its status badge, so the status is not buried in a sentence. */
function TabSummary({ summary, icon: Icon }: { summary: CustomerTabSummary; icon: LucideIcon }) {
  return (
    <div className="tw:mb-4 tw:flex tw:items-center tw:gap-3">
      <span aria-hidden="true" className="tw:flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl tw:bg-primary/10 tw:text-primary">
        <Icon className="tw:size-5" />
      </span>
      <div className="tw:flex tw:min-w-0 tw:flex-wrap tw:items-center tw:gap-2">
        <h3 className="tw:m-0 tw:text-lg tw:font-semibold tw:text-foreground">{summary.title}</h3>
        {summary.status ? <StatusBadge status={summary.status} /> : null}
      </div>
    </div>
  );
}

/** Two columns of label-over-value facts on wider screens, one on phones. */
function FactsGrid({ rows }: { rows: readonly CustomerDetailFact[] }) {
  return (
    <dl className="tw:m-0 tw:grid tw:grid-cols-1 tw:gap-3 tw:sm:grid-cols-2">
      {rows.map((row) => {
        const Icon = row.icon;
        return (
          <div key={row.label} className="tw:flex tw:items-center tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-muted/30 tw:px-4 tw:py-3.5">
            {Icon ? (
              <span aria-hidden="true" className="customer-detail__fact-icon tw:flex tw:size-9 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl">
                <Icon className="tw:size-4.5" />
              </span>
            ) : null}
            <div className="tw:min-w-0 tw:flex-1">
              <dt className="tw:text-xs tw:font-medium tw:text-muted-foreground">{row.label}</dt>
              <dd className="tw:m-0 tw:mt-0.5 tw:wrap-break-word tw:text-base tw:font-semibold tw:text-foreground">{row.value}</dd>
            </div>
          </div>
        );
      })}
    </dl>
  );
}

export function ContractTabPanel({ summary, facts, contractHref }: { summary: CustomerTabSummary | null; facts: readonly CustomerDetailFact[]; contractHref: string | null }) {
  return (
    <TabPanelShell label="Contract">
      {summary ? <TabSummary summary={summary} icon={FileText} /> : null}
      {facts.length ? <FactsGrid rows={facts} /> : <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">No contract yet.</p>}
      {contractHref ? (
        <div className="tw:mt-4">
          <Link href={contractHref} className={buttonVariants({ variant: "indigo", className: "tw:min-h-11 tw:sm:min-h-8" })}>
            <FileText aria-hidden="true" />
            Open Contract
          </Link>
        </div>
      ) : null}
    </TabPanelShell>
  );
}

export function SalesTabPanel({
  summary,
  facts,
  saleValueCentavos,
}: {
  summary: CustomerTabSummary | null;
  facts: readonly CustomerDetailFact[];
  /** Integer centavos; null hides the value line. */
  saleValueCentavos: number | null;
}) {
  return (
    <TabPanelShell label="Sales">
      {summary ? <TabSummary summary={summary} icon={ShoppingCart} /> : null}
      {facts.length ? <FactsGrid rows={facts} /> : <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">No sale yet.</p>}
      {saleValueCentavos != null ? (
        <p className="customer-detail__valuebar tw:m-0 tw:mt-3 tw:flex tw:items-center tw:gap-2 tw:rounded-xl tw:px-4 tw:py-3">
          <Coins aria-hidden="true" className="tw:size-5 tw:shrink-0 tw:text-primary" />
          <span className="tw:text-sm tw:font-semibold tw:text-foreground">Sale Value</span>
          <Money value={saleValueCentavos} className="tw:text-base tw:font-bold tw:text-primary" />
        </p>
      ) : null}
    </TabPanelShell>
  );
}

export function MembershipTabPanel({
  status,
  cardId,
  validUntil,
  onHold,
}: {
  status: string;
  cardId: string | null;
  /** Ready-to-show text, for example a date or "Starts when the card is claimed". */
  validUntil: string;
  onHold: boolean;
}) {
  return (
    <TabPanelShell label="Membership">
      <dl className="tw:m-0 tw:flex tw:flex-col">
        <div className="tw:flex tw:items-start tw:gap-3 tw:border-b tw:border-border tw:py-2.5">
          <dt className="tw:flex tw:w-40 tw:shrink-0 tw:items-center tw:gap-1.5 tw:text-sm tw:text-muted-foreground">
            <BadgeCheck aria-hidden="true" className="tw:size-4 tw:shrink-0" />
            <span className={LABEL_COLON}>Status</span>
          </dt>
          <dd className="tw:m-0 tw:min-w-0 tw:flex-1">
            <StatusBadge status={status} />
          </dd>
        </div>
        <div className="tw:flex tw:items-start tw:gap-3 tw:border-b tw:border-border tw:py-2.5">
          <dt className="tw:flex tw:w-40 tw:shrink-0 tw:items-center tw:gap-1.5 tw:text-sm tw:text-muted-foreground">
            <CreditCard aria-hidden="true" className="tw:size-4 tw:shrink-0" />
            <span className={LABEL_COLON}>Card ID</span>
          </dt>
          <dd className="tw:m-0 tw:min-w-0 tw:flex-1 tw:wrap-break-word tw:text-sm tw:font-medium tw:text-foreground">
            {cardId ?? "—"}
          </dd>
        </div>
        <div className="tw:flex tw:items-start tw:gap-3 tw:border-b tw:border-border tw:py-2.5">
          <dt className="tw:flex tw:w-40 tw:shrink-0 tw:items-center tw:gap-1.5 tw:text-sm tw:text-muted-foreground">
            <CalendarDays aria-hidden="true" className="tw:size-4 tw:shrink-0" />
            <span className={LABEL_COLON}>Valid Until</span>
          </dt>
          <dd className="tw:m-0 tw:min-w-0 tw:flex-1 tw:wrap-break-word tw:text-sm tw:font-medium tw:text-foreground">
            {validUntil}
          </dd>
        </div>
        <div className="tw:flex tw:items-start tw:gap-3 tw:py-2.5">
          <dt className="tw:flex tw:w-40 tw:shrink-0 tw:items-center tw:gap-1.5 tw:text-sm tw:text-muted-foreground">
            <ShieldAlert aria-hidden="true" className="tw:size-4 tw:shrink-0" />
            <span className={LABEL_COLON}>Hold</span>
          </dt>
          <dd className="tw:m-0 tw:min-w-0 tw:flex-1 tw:text-sm tw:font-medium tw:text-foreground">
            {onHold ? <ToneBadge tone="warning">On hold</ToneBadge> : "Not on hold"}
          </dd>
        </div>
      </dl>
    </TabPanelShell>
  );
}

function auditIcon(label: string): { Icon: LucideIcon; tone: BadgeTone } {
  const text = label.toLowerCase();
  if (text.includes("reject") || text.includes("delete") || text.includes("fail")) return { Icon: XCircle, tone: "danger" };
  if (text.includes("approv") || text.includes("confirm") || text.includes("verif")) return { Icon: BadgeCheck, tone: "success" };
  if (text.includes("submit") || text.includes("sent")) return { Icon: Send, tone: "info" };
  if (text.includes("upload")) return { Icon: Upload, tone: "indigo" };
  if (text.includes("document") || text.includes("print") || text.includes("prepar")) return { Icon: FileText, tone: "brand" };
  if (text.includes("payment") || text.includes("receipt") || text.includes("price")) return { Icon: Coins, tone: "warning" };
  if (text.includes("created") || text.includes("new")) return { Icon: FilePlus, tone: "teal" };
  return { Icon: History, tone: "neutral" };
}

function AuditHeading({ count }: { count?: number }) {
  return (
    <div className="tw:mb-4 tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
      <div className="tw:flex tw:min-w-0 tw:items-center tw:gap-3">
        <span aria-hidden="true" className="tw:flex tw:size-10 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-xl tw:bg-primary/10 tw:text-primary">
          <History className="tw:size-5" />
        </span>
        <div className="tw:min-w-0">
          <h3 className="tw:m-0 tw:text-lg tw:font-semibold tw:text-foreground">Audit Log</h3>
          <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">Recorded actions for this customer.</p>
        </div>
      </div>
      {count != null && count > 0 ? <ToneBadge tone="neutral">{count} {count === 1 ? "Event" : "Events"}</ToneBadge> : null}
    </div>
  );
}

export function AuditTabPanel({
  events,
  authorized,
  loading = false,
  failed = false,
  onRetry,
}: {
  events: readonly CustomerDetailActivity[];
  /** False renders the restriction note instead of the list. */
  authorized: boolean;
  loading?: boolean;
  failed?: boolean;
  onRetry?: () => void;
}) {
  if (!authorized) {
    return (
      <TabPanelShell label="Audit log">
        <InfoNote>Audit history is restricted.</InfoNote>
      </TabPanelShell>
    );
  }
  if (loading) {
    return (
      <TabPanelShell label="Audit log">
        <p role="status" className="tw:m-0 tw:text-sm tw:text-muted-foreground">Loading audit history…</p>
      </TabPanelShell>
    );
  }
  if (failed) {
    return (
      <TabPanelShell label="Audit log">
        <ErrorState title="We could not load audit history" text="Try loading this customer's audit history again." onRetry={onRetry} />
      </TabPanelShell>
    );
  }
  return (
    <TabPanelShell label="Audit log">
      <AuditHeading count={events.length} />
      {events.length === 0 ? (
        <p className="tw:m-0 tw:text-sm tw:text-muted-foreground">No audit events.</p>
      ) : (
        <ol className="tw:m-0 tw:flex tw:list-none tw:flex-col tw:gap-2.5 tw:p-0">
          {events.map((event) => {
            const { Icon, tone } = auditIcon(event.label);
            return (
              <li
                key={event.id}
                className="tw:flex tw:items-start tw:gap-3 tw:rounded-xl tw:border tw:border-border tw:bg-muted/20 tw:p-3.5 tw:transition-colors tw:hover:border-primary/25 tw:hover:bg-muted/40"
              >
                <span aria-hidden="true" className={cn("tw:flex tw:size-9 tw:shrink-0 tw:items-center tw:justify-center tw:rounded-lg", toneClass(tone))}>
                  <Icon className="tw:size-4" />
                </span>
                <div className="tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:gap-1">
                  <span className="tw:text-sm tw:font-medium tw:wrap-break-word tw:text-foreground">{event.label}</span>
                  <time dateTime={event.timestamp} className="tw:flex tw:items-center tw:gap-1 tw:text-xs tw:text-muted-foreground">
                    <Clock3 aria-hidden="true" className="tw:size-3.5 tw:shrink-0" />
                    {formatManilaDateTime(event.timestamp)}
                  </time>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </TabPanelShell>
  );
}
