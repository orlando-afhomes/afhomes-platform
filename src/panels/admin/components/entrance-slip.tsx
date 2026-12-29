import { flushSync } from "react-dom";
import { createRoot } from "react-dom/client";
import { toast } from "sonner";
import type { EntranceTicket } from "@/data/contracts/vip-work";
import { formatDate } from "@/shared/lib/format-date";
import { formatPeso } from "@/shared/lib/money";
import "./entrance-slip.css";

const people = (count: number, word: string) => `${count} ${word}${count === 1 ? "" : "s"}`;

/** What the guest takes to the ticket window. */
export function EntranceSlip({ ticket }: { ticket: EntranceTicket }) {
  const tickets = ticket.holders + ticket.companions;
  const each = ticket.companions ? Math.round(ticket.feeCentavos / ticket.companions) : 0;
  return (
    <article aria-label="Entrance slip" className="entrance-slip">
      <header className="entrance-slip__head">
        {/* eslint-disable-next-line @next/next/no-img-element -- also drawn in the print window */}
        <span className="entrance-slip__logo"><img src="/images/logo.png" alt="AFhomes logo" /></span>
        <div>
          <div className="entrance-slip__title">Entrance Slip</div>
          <div className="entrance-slip__when">{formatDate(ticket.date)}, {ticket.time}</div>
        </div>
      </header>
      <div aria-hidden="true" className="entrance-slip__band" />
      <div className="entrance-slip__body">
        <div className="entrance-slip__member">
          <div>
            <div className="entrance-slip__name">{ticket.name}</div>
            <div className="entrance-slip__number">{ticket.vipNumber}</div>
          </div>
          {ticket.level ? <span className="entrance-slip__level">{ticket.level}</span> : null}
        </div>
        <dl className="entrance-slip__lines">
          <div><dt>{people(ticket.holders, "cardholder")}</dt><dd>Free</dd></div>
          {ticket.companions ? <div><dt>{people(ticket.companions, "companion")}{ticket.feeCentavos ? ` × ${formatPeso(each)}` : ""}</dt><dd>{ticket.feeCentavos ? formatPeso(ticket.feeCentavos) : "Free"}</dd></div> : null}
          {ticket.departure ? <div><dt>Staying until</dt><dd>{formatDate(ticket.departure)}</dd></div> : null}
          {ticket.originalSlip ? <div><dt>Coming back, slip</dt><dd>{ticket.originalSlip}</dd></div> : null}
        </dl>
        <div className="entrance-slip__pay"><span>To Pay</span><strong>{ticket.feeCentavos ? formatPeso(ticket.feeCentavos) : "Free"}</strong></div>
      </div>
      <footer className="entrance-slip__stub">
        <div className="entrance-slip__no">Slip No.<strong>{ticket.slip}</strong><small>Show this at the ticket window.</small></div>
        <div className="entrance-slip__tickets"><strong>{tickets}</strong>{tickets === 1 ? "Ticket" : "Tickets"}</div>
      </footer>
    </article>
  );
}

/** Prints only the slip, in its own window, with this page's styles. */
export function printTicket(ticket: EntranceTicket) {
  const page = window.open("", "_blank", "width=480,height=720");
  if (!page) return void toast.error("Allow pop-ups to print.");
  const styles = [...document.querySelectorAll('style, link[rel="stylesheet"]')].map((node) => page.document.importNode(node, true) as HTMLElement);
  const loaded = styles.filter((node) => node.tagName === "LINK").map((node) => new Promise((resolve) => { node.onload = node.onerror = resolve; }));
  page.document.title = `Entrance slip ${ticket.slip}`;
  page.document.head.append(...styles);
  page.document.body.className = `${document.body.className} entrance-slip-print`;
  const host = page.document.body.appendChild(page.document.createElement("div"));
  flushSync(() => createRoot(host).render(<EntranceSlip ticket={ticket} />));
  const picture = host.querySelector("img");
  void Promise.all([...loaded, picture?.decode?.().catch(() => undefined)]).then(() => page.print());
}
