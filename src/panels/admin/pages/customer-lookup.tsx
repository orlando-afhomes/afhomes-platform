"use client";

import { VALIDITY_NOT_STARTED } from "@/modules/membership/rules";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { AdminPage } from "@/shared/components/admin/admin-page";
import { CUSTOMER_LOOKUP_GRANTS } from "../navigation";
import { useRoleAwareAdminNavigation } from "../use-navigation";
import { Button } from "@/shared/ui/button";
import { EnterResortBillButton } from "./stay-points";
import { BadgeCheck, BriefcaseBusiness, CalendarDays, ChevronRight, Coins, CreditCard, Crown, IdCard, Mail, Percent, QrCode, ShieldCheck, Sun, UserRound, X, type LucideIcon } from "lucide-react";
import { useCardScan, useCustomerLookup, useVipProducts } from "@/data/business-queries";
import { looksLikeCardCode, looksLikePrintedCode, parseCardCode, PRINTED_CARD } from "@/modules/customer-portal/card-code";
import type { CardScanResult, PortalNotice } from "@/modules/customer-portal/types";
import { InfoNote } from "@/shared/components/modern/detail-list";
import { StatusBadge } from "@/shared/components/modern/status-badge";
import { CardScanDialog } from "../components/scan-dialog";
import { CUSTOMER_LOOKUP_MIN_LENGTH, type CustomerLookupResult } from "@/data/contracts/membership-repository";
import { SearchInput } from "@/shared/components/modern/search-input";
import { TextLinesSkeleton } from "@/shared/components/modern/skeletons";
import { formatDate } from "@/shared/lib/format-date";
import { isHexColor } from "@/modules/vip/tier-levels";
import { PlanCardImage } from "../components/customer-summary";
import { useTierDisplayName } from "../components/use-name";

const SUGGESTION_LIMIT = 6;
const DEBOUNCE_MS = 300;
/** What the search box accepts, shown under the page title. */
const SEARCH_KEYS: { icon: LucideIcon; label: string }[] = [
  { icon: UserRound, label: "Name" },
  { icon: IdCard, label: "Customer ID" },
  { icon: CreditCard, label: "VIP Number" },
  { icon: Mail, label: "Email" },
];
const numberFormat = new Intl.NumberFormat("en-PH");

/** What staff read when a scanned card cannot be used today. */
const STOPPED_CARD: Record<NonNullable<PortalNotice>, { status: string; label: string; title: string }> = {
  hold: { status: "on_hold", label: "Payment Hold", title: "This card has a payment hold" },
  suspended: { status: "suspended", label: "Suspended", title: "This card is suspended" },
  expired: { status: "expired", label: "Expired", title: "This card has expired" },
};

/** The card code inside the typed text: a hand scanner adds it after whatever is already in the box. */
function cardCodeIn(text: string): string | null {
  const start = text.toUpperCase().lastIndexOf("AFH1.");
  const code = start < 0 ? "" : text.slice(start);
  return looksLikeCardCode(code) ? code : null;
}

/** The code printed on the plastic card, which this box cannot open. */
const printedIn = (text: string) => looksLikePrintedCode(text.slice(Math.max(0, text.toUpperCase().lastIndexOf("AFVIP-"))));

export function CustomerLookupPage() {
  const allowed = useRoleAwareAdminNavigation().some((item) => item.id === "customer-lookup");
  return (
    <AdminPage
      anyOf={CUSTOMER_LOOKUP_GRANTS}
      allowed={allowed}
      title="Customer Search"
      hideTitle
      crumbs={[{ label: "Customer Search" }]}
    >
      <CustomerLookupPanel />
    </AdminPage>
  );
}

/**
 * Staff Customer Search, copied from the v2 process (UI21): live search from 2 characters, up to
 * 6 suggestions, then the card. Staff only; there is no public customer or card lookup (R11).
 * shortcut: the v2 government ID side of the card is left out; v3 stores no ID images yet.
 */
export function CustomerLookupPanel() {
  const { identity } = useDevIdentity();
  return <CustomerLookupSession key={identity.id} counter={identity.roles.includes("gsd")} />;
}

function CustomerLookupSession({ counter }: { counter: boolean }) {
  const [input, setInput] = useState("");
  const [term, setTerm] = useState("");
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [active, setActive] = useState(-1);
  const field = useRef<HTMLInputElement>(null);
  const lookup = useCustomerLookup(term);
  const tierName = useTierDisplayName();

  const scan = useCardScan();
  const [scanning, setScanning] = useState(false);
  const cardCode = cardCodeIn(input);

  // The camera and a hand scanner both end here: the code leaves the box and is checked once.
  const scanCode = (code: string) => {
    setInput("");
    setTerm("");
    setSelectedId(null);
    setActive(-1);
    scan.mutate(code);
  };

  useEffect(() => {
    // A card code is never searched as a name, not even while a scanner is still typing it.
    const timer = window.setTimeout(() => setTerm(cardCodeIn(input) || printedIn(input) ? "" : input), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [input]);

  // The typed text counts too, so clearing the box hides the old matches at once instead of after the delay.
  const tooShort = Math.min(term.trim().length, input.trim().length) < CUSTOMER_LOOKUP_MIN_LENGTH;
  const results = lookup.data ?? [];
  const suggestions = results.slice(0, SUGGESTION_LIMIT);
  const listId = useId();
  const keysId = useId();
  // Once a customer is picked, the list of matches is hidden and only that customer's details show.
  const picked = suggestions.find((item) => item.membershipId === selectedId);
  const showingList = !tooShort && !picked && !lookup.isLoading && !lookup.error && suggestions.length > 0;
  const activeIndex = showingList ? Math.min(active, suggestions.length - 1) : -1;
  const search = (next: string) => {
    setSelectedId(null);
    setActive(-1);
    const code = cardCodeIn(next);
    if (code && parseCardCode(code)) return scanCode(code);
    setInput(next);
    // A new search replaces the scanned card, and an answer that is still on its way is ignored.
    if (!scan.isIdle) scan.reset();
  };
  // Arrow keys move through the suggestions and Enter opens the highlighted customer, so search needs no mouse.
  const onSearchKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (!showingList) return;
    const count = suggestions.length;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActive(activeIndex < 0 ? 0 : (activeIndex + 1) % count);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive(activeIndex <= 0 ? count - 1 : activeIndex - 1);
    } else if (event.key === "Enter" && activeIndex >= 0) {
      event.preventDefault();
      setSelectedId(suggestions[activeIndex].membershipId);
    } else if (event.key === "Escape") {
      setActive(-1);
    }
  };

  return (
    <div className="customer-lookup">
      <section className="customer-lookup__hero" data-view={picked || scan.data ? "customer" : tooShort && scan.isIdle ? "start" : "results"} aria-label="Search">
        <div className="customer-lookup__intro">
          <h1>Customer Search</h1>
          <p id={keysId}>Search an active VIP customer by</p>
          <ul className="customer-lookup__keys" aria-labelledby={keysId}>
            {SEARCH_KEYS.map(({ icon: Icon, label }) => (
              <li key={label}><Icon aria-hidden="true" />{label}</li>
            ))}
          </ul>
          <div className="customer-lookup__search-box">
            <SearchInput
              label="Find customer"
              placeholder="Search customer"
              value={picked ? picked.customerName : input}
              onChange={search}
              className="customer-lookup__search-field"
              inputProps={{
                ref: field,
                onKeyDown: onSearchKeyDown,
                "aria-controls": showingList ? listId : undefined,
                "aria-activedescendant": activeIndex >= 0 ? `${listId}-${activeIndex}` : undefined,
                "aria-autocomplete": "list",
              }}
            />
            {input || scan.data ? (
              <Button type="button" variant="ghost" size="icon" className="customer-lookup__clear" aria-label="Clear search" onClick={() => { search(""); field.current?.focus(); }}>
                <X aria-hidden="true" />
              </Button>
            ) : null}
          </div>
          <Button type="button" className="customer-lookup__scan" loading={scan.isPending} onClick={() => setScanning(true)}>
            <QrCode aria-hidden="true" />Scan Card QR
          </Button>
        </div>
        <div className="customer-lookup__art" aria-hidden="true">
          <PlanCardImage code="B1" className="customer-lookup__art-card" priority />
          <PlanCardImage code="S1" className="customer-lookup__art-card" priority />
          <PlanCardImage code="G1" className="customer-lookup__art-card" priority />
        </div>
      </section>
      <div role="status" aria-live="polite">
        {printedIn(input) ? (
          <p className="customer-lookup__results customer-lookup__message">{PRINTED_CARD}</p>
        ) : cardCode ? (
          <p className="customer-lookup__results customer-lookup__message">Reading the card code. If nothing opens, clear the box and scan again.</p>
        ) : scan.isPending ? (
          <div className="customer-lookup__results customer-lookup__message"><TextLinesSkeleton lines={2} /></div>
        ) : scan.error ? (
          <div role="alert" className="customer-lookup__results customer-lookup__message tw:text-destructive">
            <p className="tw:font-medium">The card could not be opened.</p>
            <p>{scan.error instanceof Error ? scan.error.message : "Please scan again, or search by name."}</p>
          </div>
        ) : tooShort || picked ? null : (
          <div className="customer-lookup__results">
            {lookup.isLoading ? (
              <div className="customer-lookup__message"><TextLinesSkeleton lines={2} /></div>
            ) : lookup.error ? (
              <div role="alert" className="customer-lookup__message tw:text-destructive">
                <p className="tw:font-medium">Customer Search is unavailable right now.</p>
                <p>{lookup.error instanceof Error ? lookup.error.message : "Please try again. If this continues, contact AFhomes support."}</p>
              </div>
            ) : results.length === 0 ? (
              <div className="customer-lookup__message">
                <p className="tw:font-medium">No active VIP customer found.</p>
                <p className="tw:text-muted-foreground">Check the name and try again.</p>
              </div>
            ) : (
              <>
                <p className="customer-lookup__count">
                  {results.length > SUGGESTION_LIMIT
                    ? `Showing the first ${SUGGESTION_LIMIT} matches. Type more to narrow the list.`
                    : results.length === 1 ? "1 active customer found" : `${results.length} active customers found`}
                </p>
                <SuggestionList items={suggestions} listId={listId} activeIndex={activeIndex} tierName={tierName} counter={counter} onPick={setSelectedId} />
              </>
            )}
          </div>
        )}
      </div>
      {scan.data ? <ScannedCard key={scan.submittedAt} result={scan.data} code={scan.variables!} tierName={tierName(scan.data.productCode) ?? scan.data.productCode} counter={counter} /> : null}
      {scanning ? <CardScanDialog onClose={() => setScanning(false)} onScan={scanCode} /> : null}
      {picked ? <LookupCard key={picked.membershipId} item={picked} tierName={tierName(picked.productCode) ?? picked.productCode} counter={counter} /> : null}
    </div>
  );
}

function SuggestionList({
  items,
  listId,
  activeIndex,
  tierName,
  counter,
  onPick,
}: {
  items: CustomerLookupResult[];
  listId: string;
  activeIndex: number;
  tierName: ReturnType<typeof useTierDisplayName>;
  counter: boolean;
  onPick: (id: string) => void;
}) {
  const { data: products } = useVipProducts();
  return (
    <ul id={listId} aria-label="Suggested customers">
      {items.map((item, index) => (
        <li key={item.membershipId}>
          <Button variant="ghost"
            type="button"
            id={`${listId}-${index}`}
            data-active={index === activeIndex ? "true" : undefined}
            ref={index === activeIndex ? (node) => node?.scrollIntoView?.({ block: "nearest" }) : undefined}
            onClick={() => onPick(item.membershipId)}
            className="customer-lookup__suggestion"
          >
            <span aria-hidden="true" className="customer-lookup__thumb">
              <PlanCardImage code={item.productCode as CustomerLookupResult["productCode"]} colorKey={products?.find((entry) => entry.code === item.productCode)?.tierColorKey} />
            </span>
            <span className="customer-lookup__suggestion-name">
              <strong>{item.customerName}</strong>
              <small>VIP No. {item.vipNumber ?? "—"}</small>
            </span>
            <TierBadge code={item.productCode} name={tierName(item.productCode) ?? item.productCode} />
            {!counter ? <span className="customer-lookup__suggestion-points"><strong>{numberFormat.format(item.totalPoints)}</strong> points</span> : null}
            <ChevronRight aria-hidden="true" />
          </Button>
        </li>
      ))}
    </ul>
  );
}

function TierBadge({ code, name, icon = false }: { code: CustomerLookupResult["productCode"]; name: string; icon?: boolean }) {
  const { data: products } = useVipProducts();
  const color = products?.find((entry) => entry.code === code)?.tierColorKey;
  return (
    <span className="customer-lookup__badge customer-lookup__tier" data-tier={color} style={color && isHexColor(color) ? { color, borderColor: color } : undefined}>
      {icon ? <Crown aria-hidden="true" /> : null}
      {name}
    </span>
  );
}

/** The card a QR code opened. Scanning only finds it: staff still check the ID, and a stopped card gives no points (doc 10). */
function ScannedCard({ result, code, tierName, counter }: { result: CardScanResult; code: string; tierName: string; counter: boolean }) {
  const stopped = result.notice ? STOPPED_CARD[result.notice] : null;
  return (
    <div className="customer-lookup">
      {stopped ? (
        <div role="alert">
          <InfoNote tone="danger" title={stopped.title}>The card cannot be used today. Do not give the VIP discount or earn points with it.</InfoNote>
        </div>
      ) : null}
      <LookupCard item={result} tierName={tierName} counter={counter} notice={result.notice} scanned />
      <section className="customer-lookup__results customer-lookup__counter" aria-label="At the counter">
        <InfoNote tone="warning" title="Check the member's valid ID">The name on the ID must match the name on this card.</InfoNote>
        {stopped ? null : (
          <>
            <dl className="customer-lookup__discount">
              <dt><Percent aria-hidden="true" /> VIP Discount</dt>
              <dd>{result.discountPercent === null ? "Not stated in the contract" : `${result.discountPercent}%`}</dd>
            </dl>
            <div className="customer-lookup__action">
              <EnterResortBillButton discountPercent={result.discountPercent}
                selected={{ membershipId: result.membershipId, holderName: result.customerName, vipNumber: result.vipNumber ?? "", holder: "primary", scannedCode: code }} />
            </div>
          </>
        )}
      </section>
    </div>
  );
}

/**
 * Only the fields the search actually returns are shown: the lookup covers active, unexpired
 * memberships but carries no financial-hold data, so no hold text is invented here.
 * The counter role (GSD) sees neither the points nor Earn Points.
 */
function LookupCard({ item, tierName, counter, notice = null, scanned = false }: {
  item: Omit<CustomerLookupResult, "productCode"> & { productCode: string };
  tierName: string;
  counter: boolean;
  notice?: PortalNotice;
  /** A scanned card has its own counter section with the Earn Points button. */
  scanned?: boolean;
}) {
  const { data: products } = useVipProducts();
  const card = useRef<HTMLElement>(null);
  // The picked row is gone, so focus moves to the card that replaced it.
  useEffect(() => card.current?.focus({ preventScroll: true }), []);
  return (
    <section ref={card} tabIndex={-1} className="customer-lookup__customer" aria-label={`Customer card of ${item.customerName}`}>
      <div className="customer-lookup__profile">
        <div className="customer-lookup__stage">
          <PlanCardImage code={item.productCode as CustomerLookupResult["productCode"]} colorKey={products?.find((entry) => entry.code === item.productCode)?.tierColorKey} className="customer-lookup__card-image" priority />
        </div>
        <div className="customer-lookup__details">
          <div className="customer-lookup__name">
            <h2>{item.customerName}</h2>
            {notice ? null : <span className="customer-lookup__verified" title="Active membership"><BadgeCheck aria-hidden="true" /></span>}
          </div>
          <div className="customer-lookup__badges">
            <TierBadge code={item.productCode as CustomerLookupResult["productCode"]} name={tierName} icon />
            {notice ? <StatusBadge status={STOPPED_CARD[notice].status} label={STOPPED_CARD[notice].label} />
              : <span className="customer-lookup__badge customer-lookup__status"><ShieldCheck aria-hidden="true" />Active membership</span>}
          </div>
          <dl className="customer-lookup__facts">
            <Fact icon={CreditCard} term="VIP Card No." value={item.vipNumber ?? "—"} className="customer-lookup__number" />
            <Fact icon={IdCard} term="Customer ID" value={item.customerNumber ?? "—"} />
            <Fact icon={CalendarDays} term="Valid Until" value={item.validUntil ? formatDate(item.validUntil) : VALIDITY_NOT_STARTED} />
          </dl>
        </div>
      </div>
      {!counter ? (
        <div className="customer-lookup__points">
          <dl className="customer-lookup__balances">
            <Fact icon={Coins} term="Total Points" value={numberFormat.format(item.totalPoints)} className="customer-lookup__total" />
            <Fact icon={BriefcaseBusiness} term="Weekday Points" value={numberFormat.format(item.weekdayPoints)} share={item.totalPoints > 0 ? item.weekdayPoints / item.totalPoints : 0} />
            <Fact icon={Sun} term="Weekend Points" value={numberFormat.format(item.weekendPoints)} share={item.totalPoints > 0 ? item.weekendPoints / item.totalPoints : 0} className="customer-lookup__weekend" />
          </dl>
          {scanned ? null : (
            <div className="customer-lookup__action">
              <EnterResortBillButton selected={{ membershipId: item.membershipId, holderName: item.customerName, vipNumber: item.vipNumber ?? "" }} />
            </div>
          )}
        </div>
      ) : null}
    </section>
  );
}

/** One labelled value with its icon; `share` (0 to 1) adds the part-of-total bar. */
function Fact({ icon: Icon, term, value, share, className }: { icon: LucideIcon; term: string; value: string; share?: number; className?: string }) {
  return (
    <div className={className ? `customer-lookup__fact ${className}` : "customer-lookup__fact"}>
      <dt><span className="customer-lookup__fact-icon"><Icon aria-hidden="true" /></span>{term}</dt>
      <dd>
        {value}
        {share === undefined ? null : <span aria-hidden="true" className="customer-lookup__bar"><span style={{ width: `${share * 100}%` }} /></span>}
      </dd>
    </div>
  );
}
