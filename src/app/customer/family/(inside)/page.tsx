import { Suspense } from "react";
import { FamilyScreen } from "@/panels/customer/family-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { FamilyView } from "@/panels/customer/views/family-view";

export const generateMetadata = pageTitle("familyTitle");

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="family" />}>
      <FamilyScreen view={FamilyView} />
    </Suspense>
  );
}
