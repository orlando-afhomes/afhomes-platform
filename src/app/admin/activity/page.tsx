import { ActivityPage } from "@/panels/admin/pages/activity";

// The admin shell authenticates client-side, so segments are not validated at instant-navigation time.
export const instant = false;

export default function Page() {
  return <ActivityPage />;
}
