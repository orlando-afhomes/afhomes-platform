import { Suspense } from "react";
import { pageTitle } from "@/panels/customer/page-title";
import { WrongAddress } from "@/panels/customer/wrong-address";

export const generateMetadata = pageTitle("noPage");

/** Any member address that does not exist, so a member never lands on the staff "not found" page. */
export default function Page() {
  return (
    <Suspense>
      <WrongAddress />
    </Suspense>
  );
}
