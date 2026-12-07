import { SalesNetworkMemberDetailPage } from "@/panels/admin/pages/sales-network-member-detail-page";

// The admin shell authenticates client-side, so segments are not validated at instant-navigation time.
export const instant = false;

// One placeholder id lets Next prebuild this page's shell at build time, so a seller URL it has not seen before is not
// rendered from scratch on first visit. The page reads the real id in the browser; the placeholder is never linked.
export function generateStaticParams() {
  return [{ id: "shell" }];
}

export default function Page() {
  return <SalesNetworkMemberDetailPage />;
}