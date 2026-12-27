import { Suspense } from "react";
import { MemberScreen } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { YearsView } from "@/panels/customer/views/years-view";

export const generateMetadata = pageTitle("years");

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="years" />}>
      <MemberScreen view={YearsView} />
    </Suspense>
  );
}
