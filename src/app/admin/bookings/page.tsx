import { Suspense } from "react";
import { BookingsAreaPage } from "@/panels/admin/pages/bookings-page";

// The admin shell authenticates client-side, so segments are not validated at instant-navigation time.
export const instant = false;

export default function Page() {
  return (
    <Suspense>
      <BookingsAreaPage />
    </Suspense>
  );
}
