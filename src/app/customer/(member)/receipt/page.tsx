import { Suspense } from "react";
import { receiptDates } from "@/modules/customer-portal/receipts";
import { MemberScreen, type ViewProps } from "@/panels/customer/member-screen";
import { pageTitle } from "@/panels/customer/page-title";
import { PageSkeleton } from "@/panels/customer/skeletons";
import { ReceiptView } from "@/panels/customer/views/receipt-view";
import { currentPortalSession } from "@/server/auth/portal-session";
import { today } from "@/server/services/common";
import { receiptPlaces } from "@/server/services/portal-receipts";

export const generateMetadata = pageTitle("sendReceipt");

/** Drawn only after MemberScreen checked who is signed in. The dates come from the same rule the server uses when the receipt arrives. */
async function ReceiptScreen(props: ViewProps) {
  // The same request already read the session, so this asks nothing new.
  const [session, places] = await Promise.all([currentPortalSession(), props.overview.notice ? [] : receiptPlaces()]);
  if (!session) return null;
  return <ReceiptView {...props} places={places} dates={receiptDates(session.membership, today())} />;
}

export default function Page() {
  return (
    <Suspense fallback={<PageSkeleton of="receipt" />}>
      <MemberScreen view={ReceiptScreen} />
    </Suspense>
  );
}
