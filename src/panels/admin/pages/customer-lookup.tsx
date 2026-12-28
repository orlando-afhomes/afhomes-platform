"use client";

import { VALIDITY_NOT_STARTED } from "@/modules/membership/rules";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { useDevIdentity } from "@/shared/providers/identity-provider";
import { AdminPage } from "@/shared/components/admin/admin-page";
import { CUSTOMER_LOOKUP_GRANTS } from "../navigation";
import { useRoleAwareAdminNavigation } from "../use-navigation";
import { Button } from "@/shared/ui/button";
import { EnterResortBillButton } from "./stay-points";
import { BadgeCheck, BriefcaseBusiness, CalendarDays, ChevronRight, Coins, CreditCard, Crown, IdCard, ShieldCheck, Sun, X, type LucideIcon } from "lucide-react";
import { useCustomerLookup, useVipProducts } from "@/data/business-queries";
import { CUSTOMER_LOOKUP_MIN_LENGTH, type CustomerLookupResult } from "@/data/contracts/membership-repository";
import { SearchInput } from "@/shared/components/modern/search-input";
import { TextLinesSkeleton } from "@/shared/components/modern/skeletons";
import { formatDate } from "@/shared/lib/format-date";
import { isHexColor } from "@/modules/vip/tier-levels";
import { PlanCardImage } from "../components/customer-summary";
import { useTierDisplayName } from "../components/use-name";

const SUGGESTION_LIMIT = 6;
const DEBOUNCE_MS = 300;
const numberFormat = new Intl.NumberFormat("en-PH");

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

  useEffect(() => {
    const timer = window.setTimeout(() => setTerm(input), DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [input]);

  // The typed text counts too, so clearing the box hides the old matches at once instead of after the delay.
  const tooShort = Math.min(term.trim().length, input.trim().length) < CUSTOMER_LOOKUP_MIN_LENGTH;
  const results = lookup.data ?? [];
  const suggestions = results.slice(0, SUGGESTION_LIMIT);
  const listId = useId();
  // Once a customer is picked, the list of matches is hidden and only that customer's details show.
  const picked = suggestions.find((item) => item.membershipId === selectedId);
  const showingList = !tooShort && !picked && !lookup.isLoading && !lookup.error && suggestions.length > 0;
  const activeIndex = showingList ? Math.min(active, suggestions.length - 1) : -1;
  const search = (next: string) => {
    setInput(next);
    setSelectedId(null);
    setActive(-1);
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
      <section className="customer-lookup__hero" data-view={picked ? "customer" : tooShort ? "start" : "results"} aria-label="Search">
        <div className="customer-lookup__intro">
          <h1>Customer Search</h1>
          <p>Search by name, Customer ID, VIP Number or email.</p>
          <div className="customer-lookup__search-box">
            <SearchInput
              label="Find customer"
              placeholder="Name of an active VIP customer"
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
            {input ? (
              <Button type="button" variant="ghost" size="icon" className="customer-lookup__clear" aria-label="Clear search" onClick={() => { search(""); field.current?.focus(); }}>
                <X aria-hidden="true" />
              </Button>
            ) : null}
          </div>
        </div>
        <div className="customer-lookup__art" aria-hidden="true">
          <PlanCardImage code="B1" className="customer-lookup__art-card" priority />
          <PlanCardImage code="S1" className="customer-lookup__art-card" priority />
          <PlanCardImage code="G1" className="customer-lookup__art-card" priority />
        </div>
      </section>
      <div role="status" aria-live="polite">
        {tooShort || picked ? null : (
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
              <PlanCardImage code={item.productCode} colorKey={products?.find((entry) => entry.code === item.productCode)?.tierColorKey} />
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

/**
 * Only the fields the search actually returns are shown: the lookup covers active, unexpired
 * memberships but carries no financial-hold data, so no hold text is invented here.
 * The counter role (GSD) sees neither the points nor Earn Points.
 */
function LookupCard({ item, tierName, counter }: { item: CustomerLookupResult; tierName: string; counter: boolean }) {
  const { data: products } = useVipProducts();
  const card = useRef<HTMLElement>(null);
  // The picked row is gone, so focus moves to the card that replaced it.
  useEffect(() => card.current?.focus({ preventScroll: true }), []);
  return (
    <section ref={card} tabIndex={-1} className="customer-lookup__customer" aria-label={`Customer card of ${item.customerName}`}>
      <div className="customer-lookup__profile">
        <div className="customer-lookup__stage">
          <PlanCardImage code={item.productCode} colorKey={products?.find((entry) => entry.code === item.productCode)?.tierColorKey} className="customer-lookup__card-image" priority />
        </div>
        <div className="customer-lookup__details">
          <div className="customer-lookup__name">
            <h2>{item.customerName}</h2>
            <span className="customer-lookup__verified" title="Active membership"><BadgeCheck aria-hidden="true" /></span>
          </div>
          <div className="customer-lookup__badges">
            <TierBadge code={item.productCode} name={tierName} icon />
            <span className="customer-lookup__badge customer-lookup__status"><ShieldCheck aria-hidden="true" />Active membership</span>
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
          <div className="customer-lookup__action">
            <EnterResortBillButton selected={{ membershipId: item.membershipId, holderName: item.customerName, vipNumber: item.vipNumber ?? "" }} />
          </div>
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
