import { Banknote, BedDouble, ClipboardCheck, ClipboardList, DoorClosed, FileText, Mail, ReceiptText, ShieldAlert, Undo2, type LucideIcon } from "lucide-react";
import type { AdminModuleId, AdminOperation } from "@/modules/identity/permissions";

export type Task = { label: string; href: string; icon: LucideIcon };
type TaskRule = Task & { module: AdminModuleId; operation: AdminOperation };

const entrance = "/admin/membership?tab=entrance";
const counter = "/admin/membership?tab=counter";

const TASKS: readonly TaskRule[] = [
  { label: "Record A Visit", href: entrance, icon: ClipboardCheck, module: "membership", operation: "vip.entrance.record" },
  { label: "Ticket Window", href: entrance, icon: Banknote, module: "membership", operation: "vip.counter.collect" },
  { label: "Close Entrance Day", href: entrance, icon: DoorClosed, module: "membership", operation: "vip.entrance.supervise" },
  { label: "New Slip", href: counter, icon: ReceiptText, module: "membership", operation: "vip.counter.approve" },
  { label: "Collect Payment", href: counter, icon: Banknote, module: "membership", operation: "vip.counter.collect" },
  { label: "Void Or Encode Slips", href: counter, icon: Undo2, module: "membership", operation: "vip.counter.supervise" },
  { label: "Daily Check", href: counter, icon: ClipboardList, module: "membership", operation: "vip.accounting" },
  { label: "Hotel Stays", href: "/admin/stay-points?tab=stays", icon: BedDouble, module: "stay-points", operation: "vip.stay.manage" },
  { label: "VIP Reports", href: "/admin/membership?tab=reports", icon: FileText, module: "membership", operation: "vip.reports.view" },
  { label: "Card Misuse", href: "/admin/membership?tab=cases", icon: ShieldAlert, module: "membership", operation: "vip.case.record" },
  { label: "Messages", href: "/admin/membership?tab=messages", icon: Mail, module: "membership", operation: "vip.email.send" },
];

/** The VIP work this account may do. Showing a task grants nothing: each page and the server check again. */
export const tasksFor = (operations: ReadonlySet<AdminOperation>, canOpen: (moduleId: AdminModuleId) => boolean): Task[] =>
  TASKS.filter((task) => operations.has(task.operation) && canOpen(task.module));
