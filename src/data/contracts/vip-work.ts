export const VIP_AREAS = ["stays", "messages", "entrance", "counter", "cases", "reports", "settings"] as const;
export type VipArea = (typeof VIP_AREAS)[number];

/** Ad blockers drop addresses with "counter" in them, so the API calls that area "outlet". */
export const vipAreaPath = (area: VipArea) => (area === "counter" ? "outlet" : area);
export const vipAreaFromPath = (path: string | undefined) => VIP_AREAS.find((area) => vipAreaPath(area) === path);

export type VipField = {
  name: string;
  label: string;
  type: "text" | "number" | "date" | "textarea" | "checkbox" | "select" | "file";
  required?: boolean;
  options?: { value: string; label: string }[];
  initial?: string;
  placeholder?: string;
};

/** A form the server offers; the screen only draws it and sends the values back. */
export type VipForm = { key: string; label: string; description?: string; danger?: boolean; fields: VipField[] };

export type VipRow = {
  id: string;
  title: string;
  kind: string;
  date: string;
  status: string;
  summary: string;
  details: { label: string; value: string; qr?: boolean }[];
  actions: VipForm[];
  /** Plain text of a numbered slip that staff can print. */
  slip?: string;
};

export type VipView = { enabled: boolean; notice?: string; forms: VipForm[]; rows: VipRow[] };

export type VipActionInput = { action: string; id: string | null; values: Record<string, string> };

export type VipActionResult = { message: string; slip?: string; file?: { name: string; content: string } };
