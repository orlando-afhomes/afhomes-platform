import type { ActionVariant } from "@/shared/ui/button";

type MenuItem = { key: string; label: string; group?: string; description?: string; variant?: ActionVariant; tone?: string; danger?: boolean };

const REVIEW = /^(approve|accept|reject|decline|verify|confirm|match|resend|finalize|request fix|send back|fix details|mark paid|add details|update details)\b/i;
const VIEW = /^(open|view|print|export|copy|previous|new number|card qr|history)\b/i;
const FOREVER = /^(delete|discard|remove)\b/i;
const GROUP_ORDER = ["Review", "Manage", "View", "Remove"];

/** Hues that read apart from each other, tried in this order when an item's own color is taken. Solid red is kept for deletes. */
const HUES: readonly ActionVariant[] = ["teal", "violet", "info", "orange", "warning", "rose", "indigo", "cyan", "gray", "success", "primary"];

const isDanger = (item: MenuItem) => item.danger || item.tone === "danger" || item.variant === "destructive" || item.variant === "danger" || item.variant === "burgundy";

function groupOf(item: MenuItem): string {
  if (isDanger(item) && FOREVER.test(item.label)) return "Remove";
  if (REVIEW.test(item.label)) return "Review";
  return VIEW.test(item.label) ? "View" : "Manage";
}

/** The color an action has in every menu: edit blue, approve green, fix amber, reject rose, stop orange, deactivate gray. */
function hueOf(item: MenuItem): ActionVariant | undefined {
  const { label, variant } = item;
  if (/^(edit|correct data|change terms)\b/i.test(label)) return "info";
  if (/^(approve|accept|verify|confirm|match|activate|reactivate|make available|mark paid|finalize)\b/i.test(label)) return "success";
  if (/^(request fix|send back|fix details|resend)\b/i.test(label)) return "warning";
  if (/^(reject|decline)\b/i.test(label)) return "rose";
  if (/^deactivate\b/i.test(label)) return "gray";
  if (isDanger(item)) return "orange";
  if (/^open\b/i.test(label)) return "indigo";
  return variant && variant !== "default" && variant !== "link" && variant !== "ghost" ? variant : undefined;
}

/**
 * Gives a row menu its headings and colors (owner decision, 2026-12-29): no two items of one menu share a color, and only a
 * delete is solid red. A menu that names its own groups, like the member menu, is left as written.
 */
export function arrangeMenu<T extends MenuItem>(items: readonly T[]): T[] {
  if (items.some((item) => item.group)) return [...items];
  const grouped = items
    .map((item) => ({ ...item, group: groupOf(item) }))
    .sort((a, b) => GROUP_ORDER.indexOf(a.group) - GROUP_ORDER.indexOf(b.group));
  const used = new Map<ActionVariant, string>();
  const take = (hue: ActionVariant, group: string) => { used.set(hue, group); return hue; };
  // An item's own color is claimed first, so a fallback never takes it from an item further down.
  const own = grouped.map((item) => {
    if (item.group === "Remove") return "destructive" as ActionVariant;
    const hue = hueOf(item);
    return hue && !used.has(hue) ? take(hue, item.group) : undefined;
  });
  return grouped.map((item, index) => {
    // shortcut: past eleven items a hue repeats, but never inside one group; add hues if a menu grows that long.
    const variant = own[index] ?? take(HUES.find((hue) => !used.has(hue)) ?? HUES.find((hue) => used.get(hue) !== item.group) ?? "gray", item.group);
    const description = item.description ?? (item.key === "purge" ? "Erases linked records too" : undefined);
    return { ...item, variant, description };
  });
}
