import { Suspense } from "react";
import { CommissionsAreaPage } from "@/panels/admin/pages/commissions-area";

// The admin shell authenticates client-side, so segments are not validated at instant-navigation time.
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <CommissionsAreaPage />
    </Suspense>
  );
}
