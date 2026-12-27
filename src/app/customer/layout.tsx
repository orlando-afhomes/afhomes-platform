import type { Metadata } from "next";
import { MemberShell } from "@/panels/customer/member-shell";
import "@/panels/customer/customer.css";

// Private pages: search engines must not list them. Titles never carry a member's name.
export const metadata: Metadata = {
  title: { default: "AFhomes VIP", template: "%s | AFhomes VIP" },
  description: "Your AFhomes VIP card and points.",
  robots: { index: false, follow: false },
};

export default function CustomerLayout({ children }: { children: React.ReactNode }) {
  return <MemberShell>{children}</MemberShell>;
}
