"use client";

import { PUBLIC_SUPPORT_INFO } from "@/modules/public-site/support-info";
import { ErrorPanel } from "@/panels/customer/error-panel";

/** The record is read on the server, so trying again means asking for the whole page again. */
export default function Error() {
  return (
    <main className="member-main">
      <ErrorPanel phoneHref={PUBLIC_SUPPORT_INFO.phoneHref} onRetry={() => window.location.reload()} />
    </main>
  );
}
