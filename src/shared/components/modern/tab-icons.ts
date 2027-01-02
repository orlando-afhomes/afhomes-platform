import {
  BadgeCheck, CalendarCog, BedDouble, Building2, CalendarDays, CircleX, Coins, CreditCard, Download, FileText, Gift, Globe, GitBranch,
  HandCoins, History, Home, Layers, LayoutDashboard, Hourglass, ListChecks, Map, MapPin, Network, PartyPopper, Percent, ReceiptText, RotateCcw, ScanSearch,
  Scale, ShieldCheck, ShoppingCart, Sparkles, Settings2, Table, Tag, Ticket, Trash2, Upload, UserCog, UserRound, UserPlus, Users, UsersRound, UtensilsCrossed, Wallet, type LucideIcon,
  ClipboardCheck,
} from "lucide-react";

/**
 * Default icon for each tab, looked up by tab value so every tab bar shows one.
 * A tab that passes its own `Icon` keeps it.
 */
export const TAB_ICONS: Record<string, LucideIcon> = {
  // Customers and sales
  customers: Users, teams: UsersRound, import: Upload, export: Download, sales: ShoppingCart, contracts: FileText, schemes: Layers, "scheme-guide": ListChecks, "old-records": History,
  registrations: UserPlus,
  // Finance
  verification: ReceiptText, collections: Wallet, cancellations: CircleX, "month-end-close": CalendarDays, reconciliation: Scale,
  // Commissions
  commissions: HandCoins, rates: Percent, allowances: Coins, "allowance-rates": Percent, recovery: RotateCcw, summary: LayoutDashboard,
  // Membership, points and redemption
  membership: BadgeCheck, memberships: BadgeCheck, "stay-points": Gift, "welcome-gift": Gift, "resort-bills": ReceiptText, "late-payments": CalendarCog,
  requests: ClipboardCheck, stays: BedDouble, entrance: ScanSearch, counter: HandCoins, cases: ShieldCheck, messages: Globe, reports: ListChecks, settings: Layers, waivers: ShieldCheck, promos: Ticket, "promo-points": Sparkles, bookings: BedDouble, "cardholder-points": CreditCard,
  // Bookings
  tables: UtensilsCrossed, waiting: Hourglass, setup: Settings2,
  // Settings
  products: Tag, "tier-codes": Layers, "points-table": Table, holidays: PartyPopper, venues: MapPin, lists: ListChecks,
  "verify-limit": ScanSearch, "data-cleanup": Trash2,
  igp: Home, "igp-projects": Map, experiences: Globe,
  // Organization and sales network
  departments: Building2, roles: UserCog, staff: UserRound, members: Users, genealogy: GitBranch, "sales-network": Network,
  // Member detail
  overview: ScanSearch, profile: UserRound, downline: Users, history: History,
};
