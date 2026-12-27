import { Suspense } from "react";
import { MemberScreen } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { HistoryView } from "@/panels/customer/views/list-views";

export const generateMetadata = pageTitle("history");

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="history" />}>
      <MemberScreen view={HistoryView} />
    </Suspense>
  );
}
