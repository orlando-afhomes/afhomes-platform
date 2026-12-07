/**
 * A catalog product code: exactly 2 characters (one uppercase letter then one digit) so it
 * fits the VIP Number tier segment (05 section 4.1); validate with isValidTierCode. The
 * seeded codes are B1, S1 and G1; an Admin can create more in the Product Catalog.
 */
export type VipTierCode = string;

export const TIER_CODE_PATTERN = /^[A-Z][0-9]$/;

export function isValidTierCode(value: string): boolean {
  return TIER_CODE_PATTERN.test(value);
}

/** The preset chart and chip colors a tier level can use; each maps to an existing design token. */
export type TierPresetColorKey = "bronze" | "silver" | "gold" | "neutral";

/** A tier color: one of the presets, or a custom six-digit hex value such as `#7c3aed`. */
export type TierColorKey = TierPresetColorKey | `#${string}`;

/**
 * Admin-managed VIP tier level (Bronze, Silver, Gold and any later level such as Platinum).
 * Products point to a level by id. A level used by a product is deactivated, never deleted (05 section 3.2).
 */
export type TierLevel = {
  id: string;
  name: string;
  colorKey: TierColorKey;
  sortOrder: number;
  status: "active" | "inactive";
  /** Present when read from the configured catalog; seed fixtures omit them. */
  configVersion?: number;
  effectiveDate?: string | null;
  changes?: ProductChange[];
};

export type ProductChange = {
  version: number;
  date: string;
  actorId: string;
  reason: string;
  summary: string;
};

/**
 * New products start as Draft and cannot be sold or shown publicly. Only a
 * Super Administrator approves them (prototype plan, Phase 3); approval is not
 * part of product creation and never assigns a VIP Number.
 */
export type ProductApprovalStatus = "draft" | "approved";

/** Customer-safe public card fields; the allowlist for the public VIP page. */
export type PublicVipProduct = {
  code: VipTierCode;
  name: string;
  tier: string;
  tierColorKey: TierColorKey;
  vipDiscountPercent: number;
  pointsPerCycle: number;
  lifetimePoints: number;
  /** Yearly tranches the lifetime points are released over (lifetime = points per cycle x cycles). */
  earningCycles: number;
  supplementaryHolders: number;
  /** Approved plain-words benefits; custom products never inherit the standard card perks. */
  benefitsSummary: string | null;
  imageUrl: string | null;
};

/**
 * VIP product configuration (doc 05). Prices and benefits are the values stated
 * in the October 2026 standard contracts (05 section 5); they are not settled
 * catalog decisions. A change creates a new configVersion and never alters
 * finalized contracts, which keep their own snapshot (05 section 3.1).
 */
export type VipProduct = {
  code: VipTierCode;
  name: string;
  /** The tier level this product belongs to (a TierLevel id). */
  tierLevelId: string;
  /** Display name of the tier level. The product repository resolves it from the level whenever products are read. */
  tier: string;
  /** Color of the tier level, resolved with `tier`. */
  tierColorKey?: TierColorKey;
  /** Integer centavos. */
  priceCentavos: number;
  /** "conflict" blocks contract finalization (D5). */
  priceStatus: "contract_stated" | "conflict";
  priceNote: string | null;
  /** Total validity in years including extension. */
  validityYears: number;
  /** Years that earn Stay Points cycles; the extension years add none (09 section 8). */
  earningCycles: number;
  vipDiscountPercent: number;
  lifetimePoints: number;
  pointsPerCycle: number;
  weekdayPointsPerCycle: number;
  weekendPointsPerCycle: number;
  minSpendPerCycleCentavos: number;
  supplementaryHolders: number;
  /** Short plain-words description for staff (optional, up to 500 characters). */
  description?: string | null;
  /** Other benefits in plain words, beyond the discount and Stay Points fields (05 section 18). Optional, up to 500 characters. */
  benefitsSummary?: string | null;
  /** Product image (browser object URL while the data is in memory) and its file name. */
  imageUrl?: string | null;
  imageFileName?: string | null;
  status: "active" | "retired";
  /** Draft until a Super Administrator approves the complete product. */
  approvalStatus: ProductApprovalStatus;
  /** Explicit opt-in for the public VIP page; only approved, active products show. */
  publiclyListed: boolean;
  configVersion: number;
  effectiveDate: string | null;
  changes: ProductChange[];
};

export type PaymentSchemeCategory = "cash" | "installment" | "move";

/** Official payment scheme register entry (05 section 8). Move schemes carry no terms until approved (D7). */
export type PaymentScheme = {
  id: string;
  label: string;
  historicalLabel: string | null;
  category: PaymentSchemeCategory;
  /** Card ID payment segment, e.g. C01 or T04 (06 section 6.3). Null where not documented. */
  paymentCode: string | null;
  /** Per-tier Card ID codes, e.g. Move B T04/T08/T12; falls back to paymentCode (06 section 6.3). */
  paymentCodeByTier?: Partial<Record<VipTierCode, string>>;
  applicableTiers: VipTierCode[];
  reservationCentavos: number | null;
  installmentCount: number | null;
  /** Equal monthly installment per tier, in centavos. No interest is ever charged (07 section 13). */
  installmentCentavosByTier: Partial<Record<VipTierCode, number>>;
  /**
   * Package price per tier for this scheme, in centavos. Empty for a tier means the
   * catalog price applies. Spot Cash carries its own Full Payment contract price (OD-11).
   */
  priceCentavosByTier: Partial<Record<VipTierCode, number>>;
  /** Monthly payment count per tier when it differs by tier (Move B: 4, 8, 12); falls back to installmentCount. */
  installmentCountByTier?: Partial<Record<VipTierCode, number>>;
  /** Down payment as basis points of the package price, including the reservation fee (Move B: 4,000). */
  downPaymentBasisPoints?: number | null;
  commercialStatus: "configured" | "pending_owner_decision";
  source: string;
  availability: "available" | "unavailable";
  /**
   * Owner hold: while set, the scheme stays pending and unavailable however its
   * terms are edited. Only the owner lifts it (not an Admin input field).
   */
  ownerHold?: string | null;
  configVersion: number;
  /** Business date the current configuration version took effect. */
  effectiveDate: string | null;
  /** Audited configuration history; finalized contracts keep their own snapshot. */
  changes: ProductChange[];
};

/** Historical and reserved tier codes: shown for reference, never auto-activated (05 sections 4 and 19). */
export const NON_ACTIVE_TIER_CODES: ReadonlyArray<{ code: string; label: string; state: "historical" | "reserved" }> = [
  { code: "B2", label: "Super Bronze", state: "historical" },
  { code: "S2", label: "Super Silver", state: "historical" },
  { code: "P1", label: "Elite Prime", state: "historical" },
  { code: "R1", label: "Elite Royale", state: "historical" },
  { code: "G2", label: "Reserved", state: "reserved" },
  { code: "P2", label: "Reserved", state: "reserved" },
  { code: "R2", label: "Reserved", state: "reserved" },
];
