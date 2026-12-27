import { Suspense } from "react";
import { MemberScreen } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { ProfileView } from "@/panels/customer/views/profile-view";

export const generateMetadata = pageTitle("myProfile");

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="profile" />}>
      <MemberScreen view={ProfileView} />
    </Suspense>
  );
}
