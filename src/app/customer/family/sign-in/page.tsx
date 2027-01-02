import { Door } from "@/panels/customer/door";
import { pageTitle } from "@/panels/customer/page-title";
import { FamilySignIn } from "@/panels/customer/views/door-views";

export const generateMetadata = pageTitle("signIn");

export default function Page() {
  return <Door view={FamilySignIn} family />;
}
