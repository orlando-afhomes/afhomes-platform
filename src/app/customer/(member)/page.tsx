import { Suspense } from "react";
import { MemberScreen } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { HomeSkeleton } from "@/panels/customer/skeletons";
import { HomeView } from "@/panels/customer/views/home-view";

export const generateMetadata = pageTitle("home");

export default function Page() {
  return (
    <Suspense fallback={<HomeSkeleton />}>
      <MemberScreen view={HomeView} />
    </Suspense>
  );
}
