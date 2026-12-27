"use client";

import { PUBLIC_SUPPORT_INFO } from "@/modules/public-site/support-info";
import { ErrorPanel } from "@/panels/customer/error-panel";

/** Keeps the bar and tabs, so the member can still go to another page. */
export default function Error() {
  return <ErrorPanel phoneHref={PUBLIC_SUPPORT_INFO.phoneHref} onRetry={() => window.location.reload()} />;
}
