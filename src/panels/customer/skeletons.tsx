import { PORTAL_TEXT } from "@/modules/customer-portal/text";
import { Skeleton } from "@/shared/ui/skeleton";
import { HeroPhoto } from "./hero-photo";

/** In both languages, because a skeleton shows before the cookies are read. */
const LoadingWord = () => (
  <span className="tw:sr-only"><span lang="en">{PORTAL_TEXT.loading.en}</span> <span lang="fil">{PORTAL_TEXT.loading.fil}</span></span>
);

const Blocks = ({ names }: { names: readonly string[] }) => names.map((name, index) => <Skeleton key={index} className={`member-skeleton member-skeleton--${name}`} />);

/** Placeholders built from the same boxes as the real pages, and as tall as a usual record, so nothing moves when it arrives. */
export function HomeSkeleton() {
  return (
    <div role="status" aria-busy="true" className="member-loading">
      <LoadingWord />
      <div className="member-hero">
        <HeroPhoto />
        <div className="member-hero__inner"><Blocks names={["hello", "figure", "card"]} /></div>
        {/* Holds the line of the picture's note. */}
        <p className="member-hero__note">&nbsp;</p>
      </div>
      <div className="member-band member-columns"><Blocks names={["rooms", "year", "latest", "bills"]} /></div>
      <div className="member-help"><Blocks names={["help"]} /></div>
    </div>
  );
}

/** The dark top and the blocks below it, page by page. Their heights are in customer.css. */
const PAGES = {
  points: { top: "member-head", head: ["title", "total"], body: "member-columns", blocks: ["kinds", "year", "links"] },
  card: { top: "member-wallet", head: ["title", "vip", "qr", "steps"], body: "member-band--narrow", blocks: ["facts"] },
  profile: { top: "member-head member-head--profile", head: ["title", "face"], body: "member-columns", blocks: ["details", "choices"] },
  years: { top: "member-head", head: ["title", "lead"], body: "member-years", blocks: ["gift", "gift", "gift"] },
  history: { top: "member-head", head: ["title", "line"], body: "member-band--narrow", blocks: ["events"] },
  purchases: { top: "member-head", head: ["title", "lead"], body: "member-band--narrow", blocks: ["list"] },
  buy: { top: "member-head", head: ["title", "line"], body: "member-columns", blocks: ["bill", "year"] },
  claim: { top: "member-head", head: ["title", "claim"], body: "member-columns", blocks: ["auto", "year"] },
  receipt: { top: "member-head", head: ["title", "lead"], body: "member-band--narrow", blocks: ["form"] },
  bookings: { top: "member-head", head: ["title", "lead"], body: "member-band--narrow", blocks: ["links", "list"] },
  messages: { top: "member-head", head: ["title", "lead"], body: "member-band--narrow", blocks: ["events"] },
  places: { top: "member-head", head: ["title", "line"], body: "member-columns", blocks: ["place", "place", "place"] },
  tour: { top: "member-head", head: ["title", "lead"], body: "member-columns", blocks: ["place", "place", "place"] },
  plan: { top: "member-head", head: ["title", "lead"], body: "member-band--narrow", blocks: ["form"] },
  family: { top: "member-wallet", head: ["title", "vip", "qr"], body: "member-columns", blocks: ["kinds", "choices"] },
  stay: { top: "member-head", head: ["title", "lead"], body: "member-band--narrow", blocks: ["form"] },
  table: { top: "member-head", head: ["title", "lead"], body: "member-band--narrow", blocks: ["form"] },
} as const;

export function PageSkeleton({ of }: { of: keyof typeof PAGES }) {
  const { top, head, body, blocks } = PAGES[of];
  return (
    <div role="status" aria-busy="true" className="member-loading">
      <LoadingWord />
      <div className={top}><Blocks names={head} /></div>
      <div className={`member-band ${body}`}><Blocks names={blocks} /></div>
    </div>
  );
}

export function DoorSkeleton() {
  return (
    <div role="status" aria-busy="true" className="member-form">
      <LoadingWord />
      <Skeleton className="member-skeleton member-skeleton--heading" />
      <Skeleton className="member-skeleton member-skeleton--field" />
      <Skeleton className="member-skeleton member-skeleton--field" />
      <Skeleton className="member-skeleton member-skeleton--button" />
    </div>
  );
}
