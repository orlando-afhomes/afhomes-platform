import { Suspense } from "react";
import { MemberScreen } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { PurchasesView } from "@/panels/customer/views/list-views";

export const generateMetadata = pageTitle("purchases");

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="purchases" />}>
      <MemberScreen view={PurchasesView} />
    </Suspense>
  );
}
