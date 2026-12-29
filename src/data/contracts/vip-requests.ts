import type { PointsBucket } from "@/modules/redemption/types";

export type VipRequestKind = "extra_years" | "points_correction" | "contact_change" | "upgrade_credit";

export type VipRequestRow = {
  id: string;
  kind: VipRequestKind;
  status: "pending" | "approved" | "rejected";
  membershipId: string;
  customerName: string;
  vipNumber: string;
  /** What changes, from and to, ready to read. */
  change: string;
  from: string;
  to: string;
  reason: string;
  /** Signed notice, ID checked or supporting document. */
  reference: string;
  /** The uploaded signed notice of an extra-years request, when there is one. */
  noticeId: string | null;
  requestedBy: string;
  decisionNote: string | null;
  createdAt: string;
};

export type ExtraYearsPreviewRow = {
  membershipId: string;
  customerName: string;
  vipNumber: string;
  level: string;
  /** Current and new last valid day; both null until the card is claimed. */
  from: string | null;
  to: string | null;
  skipped: string | null;
};

export type VipRequestsOverview = { extraYearsEnabled: boolean; items: VipRequestRow[] };

export type NoticeUploadResult = { noticeId: string; fileName: string };

export type VipRequestAction =
  | { action: "preview-years"; years: number; notice: string; productCodes: string[]; membershipId: string | null }
  | { action: "request-years"; years: number; notice: string; reason: string; membershipIds: string[] }
  | { action: "request-points"; membershipId: string; tranche: number; bucket: PointsBucket; points: number; reason: string; reference: string }
  | { action: "request-contact"; membershipId: string; mobile: string; email: string; idCheck: string; reason: string }
  | { action: "request-upgrade"; membershipId: string; weekday: number; weekend: number; agreement: string; reason: string }
  | { action: "decide"; requestIds: string[]; approved: boolean; note: string };

export type VipRequestResult = { preview: ExtraYearsPreviewRow[]; done: number };
