import { Suspense } from "react";
import { MemberScreen } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { ClaimView } from "@/panels/customer/views/claim-view";

export const generateMetadata = pageTitle("claimTitle");

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="claim" />}>
      <MemberScreen view={ClaimView} />
    </Suspense>
  );
}
