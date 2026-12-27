import { Suspense } from "react";
import { MemberScreen } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { BuyView } from "@/panels/customer/views/buy-view";

export const generateMetadata = pageTitle("buyTitle");

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="buy" />}>
      <MemberScreen view={BuyView} />
    </Suspense>
  );
}
