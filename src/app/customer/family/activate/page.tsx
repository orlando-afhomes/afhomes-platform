import { Door } from "@/panels/customer/door";
import { pageTitle } from "@/panels/customer/page-title";
import { FamilyActivate } from "@/panels/customer/views/door-views";

export const generateMetadata = pageTitle("openApp");

export default function Page() {
  return <Door view={FamilyActivate} family />;
}
