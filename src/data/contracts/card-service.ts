import type { CardHolder } from "./member-qr";

export type CardCondition = "lost" | "stolen" | "damaged";

export type CardInfo = {
  membershipId: string;
  vipNumber: string;
  issueNumber: number;
  stopped: boolean;
  /** One random code per holder; empty while the card is stopped. */
  codes: { holder: CardHolder; holderName: string; code: string }[];
  pending: { id: string; condition: CardCondition; reason: string; idCheck: string; feeReceipt: string | null; requestedBy: string } | null;
};

export type CardAction =
  | { action: "report"; condition: CardCondition; reason: string; idCheck: string; feeReceipt: string }
  | { action: "decide"; requestId: string; approved: boolean; note: string };

export type PosListStatus = {
  enabled: boolean;
  lastExportAt: string | null;
  /** Cards in the last export that must no longer work; the POS still accepts them until the new list is imported. */
  stale: string[];
};

export type PosListFile = { fileName: string; csv: string; cards: number };

export type CardLookup = { membershipId: string; holder: CardHolder; holderName: string; vipNumber: string; companionStatus: string; validUntil: string | null };
