import { Suspense } from "react";
import { MemberScreen } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { CardView } from "@/panels/customer/views/card-view";

export const generateMetadata = pageTitle("myCard");

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="card" />}>
      <MemberScreen view={CardView} />
    </Suspense>
  );
}
