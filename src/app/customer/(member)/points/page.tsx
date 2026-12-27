import { Suspense } from "react";
import { MemberScreen } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { PointsView } from "@/panels/customer/views/points-view";

export const generateMetadata = pageTitle("myPoints");

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="points" />}>
      <MemberScreen view={PointsView} />
    </Suspense>
  );
}
