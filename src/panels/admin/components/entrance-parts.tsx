"use client";

import { useRef, useState, type ReactNode } from "react";
import { ChevronRight, QrCode, Replace, type LucideIcon } from "lucide-react";
import { useVipAct } from "@/data/business-queries";
import type { EntranceCard, EntranceDesk } from "@/data/contracts/vip-work";
import { formatDate } from "@/shared/lib/format-date";
import { cn } from "@/shared/lib/utils";
import { Badge } from "@/shared/ui/badge";
import { Button } from "@/shared/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/shared/ui/dialog";
import { Input } from "@/shared/ui/input";
import { CardScanDialog } from "./scan-dialog";

/** Both codes a member can show: the one in the member app and the one on the printed card. */
const isCardCode = (code: string) => /^\s*(AFH1\.|AFVIP-)/i.test(code);

/** Sends one entrance action at a time and keeps its error for the screen. */
export function useEntranceSend() {
  const action = useVipAct("entrance");
  const [error, setError] = useState<string>();
  // Stops a second click before React has drawn the busy button.
  const saving = useRef(false);
  const send = async (name: string, values: Record<string, string>) => {
    if (saving.current) return undefined;
    saving.current = true;
    setError(undefined);
    try {
      return await action.mutateAsync({ action: name, id: null, values });
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Could not save.");
      return undefined;
    } finally {
      saving.current = false;
    }
  };
  const scan = async (code: string, desk: EntranceDesk) => {
    const result = await send("scan", { qr: code });
    const found = desk.cards.find((item) => item.membershipId === result?.card);
    if (result && !found) setError("That card is not in the list. Close this window and try again.");
    return found;
  };
  return { action, error, setError, send, scan };
}

/** The window all entrance screens share: steps on the left, the summary and the main button on the right. */
export function EntranceDialog({ title, description, summary, done, onClose, children }: { title: string; description: string; summary: ReactNode; done?: ReactNode; onClose: () => void; children: ReactNode }) {
  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="entrance-dialog tw:max-h-[calc(100dvh-2rem)] tw:gap-0 tw:overflow-y-auto tw:p-0 tw:sm:max-w-5xl">
        <DialogHeader className="tw:border-b tw:border-border tw:px-6 tw:py-4">
          <DialogTitle className="tw:text-xl">{title}</DialogTitle>
          <DialogDescription>{description}</DialogDescription>
        </DialogHeader>
        {done ? <div className="entrance-dialog__done tw:flex tw:flex-col tw:items-center tw:gap-3 tw:p-10 tw:text-center">{done}</div> : (
          <div className="entrance-dialog__body tw:flex tw:flex-col tw:md:flex-row">
            <div className="entrance-dialog__steps tw:flex tw:min-w-0 tw:flex-1 tw:flex-col tw:divide-y tw:divide-border tw:px-6">{children}</div>
            <aside aria-label="Summary" className="entrance-dialog__summary tw:flex tw:flex-col tw:gap-4 tw:bg-muted/50 tw:p-6 tw:md:w-80">{summary}</aside>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

/** Scan or search for a card; once found, it shows the card and a way to change it. */
export function CardFinder({ cards, card, busy, onPick, onScan, onReset }: { cards: EntranceCard[]; card?: EntranceCard; busy: boolean; onPick: (card: EntranceCard) => void; onScan: (code: string) => void; onReset: () => void }) {
  const [query, setQuery] = useState("");
  const [scanning, setScanning] = useState(false);
  const needle = query.trim().toLowerCase();
  // Like Customer Search, no names show until the staff types.
  const matches = needle ? cards.filter((item) => `${item.name} ${item.vipNumber}`.toLowerCase().includes(needle)).slice(0, 6) : [];
  if (card) {
    return (
      <div className={cn("card-finder__card tw:overflow-hidden tw:rounded-xl tw:border tw:bg-card", card.problem ? "tw:border-destructive/40" : "tw:border-primary/30")}>
        <div className={cn("tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3 tw:border-b tw:p-4", card.problem ? "tw:border-destructive/20 tw:bg-destructive/5" : "tw:border-primary/15 tw:bg-primary/5")}>
          <div className="tw:flex tw:min-w-0 tw:flex-col tw:gap-2">
            <div className="tw:text-xl tw:font-bold tw:wrap-anywhere">{card.name}</div>
            <div className="tw:flex tw:flex-wrap tw:gap-2">
              <Badge variant="outline">{card.level}</Badge>
              <Badge variant={card.problem ? "destructive" : "default"}>{card.problem ? "Not Valid" : "Active"}</Badge>
            </div>
          </div>
          <Button type="button" variant="outline" onClick={() => { setQuery(""); onReset(); }}><Replace aria-hidden="true" />Change Card</Button>
        </div>
        <dl className="card-finder__facts tw:m-0 tw:grid tw:gap-4 tw:p-4 tw:sm:grid-cols-2">
          <div>
            <dt className="tw:text-sm tw:text-muted-foreground">VIP Number</dt>
            <dd className="tw:m-0 tw:font-mono tw:text-base tw:font-semibold tw:wrap-anywhere">{card.vipNumber}</dd>
          </div>
          <div>
            <dt className="tw:text-sm tw:text-muted-foreground">Valid Until</dt>
            <dd className="tw:m-0 tw:text-base tw:font-semibold">{card.validUntil ? formatDate(card.validUntil) : "—"}</dd>
          </div>
        </dl>
        {card.problem ? <p className="tw:m-0 tw:px-4 tw:pb-4 tw:font-semibold tw:text-destructive">{card.problem}</p> : null}
      </div>
    );
  }
  return (
    <>
      <Button type="button" className="card-finder__scan tw:h-auto tw:min-h-20 tw:justify-start tw:gap-4 tw:rounded-2xl tw:px-5 tw:py-4 tw:text-left tw:normal-case tw:whitespace-normal" disabled={busy} onClick={() => setScanning(true)}>
        <QrCode aria-hidden="true" className="tw:size-9" />
        <span><span className="tw:block tw:text-xl tw:font-bold">Scan QR</span><span aria-hidden="true" className="tw:block tw:font-normal tw:opacity-85">Opens the camera. Fastest way.</span></span>
      </Button>
      <label className="tw:flex tw:flex-col tw:gap-2">
        <span className="tw:text-muted-foreground">Or type the member&apos;s name or VIP number</span>
        <Input type="search" value={query} autoComplete="off" placeholder="Example: Maria Santos" onChange={(event) => setQuery(event.target.value)} />
      </label>
      {matches.length ? (
        <ul aria-label="Matching cards" className="tw:m-0 tw:list-none tw:divide-y tw:divide-border tw:overflow-hidden tw:rounded-xl tw:border tw:border-border tw:p-0">
          {matches.map((item) => (
            <li key={item.membershipId}>
              <Button type="button" variant="ghost" className="tw:h-auto tw:min-h-14 tw:w-full tw:justify-start tw:gap-3 tw:rounded-none tw:px-4 tw:py-2 tw:text-left tw:normal-case tw:whitespace-normal" onClick={() => onPick(item)}>
                <span className="tw:min-w-0 tw:flex-1">
                  <span className="tw:block tw:font-semibold">{item.name}</span>
                  <span className="tw:block tw:truncate tw:text-sm tw:font-normal tw:text-muted-foreground">{item.level} · {item.vipNumber}</span>
                </span>
                <span className={cn("tw:text-sm", item.problem ? "tw:text-destructive" : "tw:text-primary")}>{item.problem ? "Not Valid" : "Active"}</span>
                <ChevronRight aria-hidden="true" />
              </Button>
            </li>
          ))}
        </ul>
      ) : needle ? <p className="tw:m-0 tw:text-destructive">No card found. Check the spelling or scan again.</p> : null}
      {scanning ? <CardScanDialog accepts={isCardCode} hint="Hold the card QR code inside the square." onClose={() => setScanning(false)} onScan={onScan} /> : null}
    </>
  );
}

export function Step({ number, title, children }: { number?: number; title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="record-visit__step tw:flex tw:flex-col tw:gap-3 tw:py-5">
      <h3 className="tw:m-0 tw:flex tw:items-center tw:gap-3 tw:text-lg tw:font-semibold">
        {number ? <span aria-hidden="true" className="tw:grid tw:size-8 tw:place-items-center tw:rounded-full tw:bg-primary tw:text-base tw:text-primary-foreground">{number}</span> : null}
        {title}
      </h3>
      {children}
    </section>
  );
}

export function Line({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <div className="record-visit__line tw:flex tw:flex-wrap tw:items-center tw:justify-between tw:gap-3">
      <div>
        <div className="tw:font-semibold">{title}</div>
        {hint ? <div className="tw:text-sm tw:text-muted-foreground">{hint}</div> : null}
      </div>
      {children}
    </div>
  );
}

export function Choice({ label, value, options, onPick }: { label: string; value: string; options: [string, string, LucideIcon][]; onPick: (value: string) => void }) {
  return (
    <div role="group" aria-label={label} className="record-visit__choice tw:flex tw:flex-wrap tw:gap-2">
      {options.map(([key, text, Icon]) => (
        <Button key={key} type="button" size="lg" variant={key === value ? "default" : "outline"} aria-pressed={key === value} onClick={() => onPick(key)}><Icon aria-hidden="true" />{text}</Button>
      ))}
    </div>
  );
}

export function Sum({ label, value }: { label: string; value: string }) {
  return <div className="tw:flex tw:justify-between tw:gap-4"><dt>{label}</dt><dd className="tw:m-0 tw:font-semibold tw:whitespace-nowrap">{value}</dd></div>;
}
