import { MemberFrame } from "@/panels/customer/member-shell";

export default function MemberLayout({ children }: { children: React.ReactNode }) {
  return <MemberFrame>{children}</MemberFrame>;
}
