import type { Metadata } from "next";
import { HelpCenterPage } from "@/panels/public/pages/help-center-page";

export const metadata: Metadata = {
  title: "Help Center | AFhomes",
  description: "Get help with the AFHomes website or Staff Panel, submit a support ticket, or find an answer in the FAQ.",
};

export default function Page() {
  return <HelpCenterPage formUrl={process.env.NEXT_PUBLIC_HELP_CENTER_FORM_URL} />;
}
