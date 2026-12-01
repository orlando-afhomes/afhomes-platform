import { Suspense } from "react";
import { connection } from "next/server";
import { AccreditationVerificationPage } from "@/panels/public/pages/accreditation-verification-page";
import { VERIFY_LIMIT_DEFAULT } from "@/modules/verify-limit/rules";
import { loadVerifyLimit } from "@/server/services/verify-quota";
import { FormSkeleton } from "@/shared/components/modern/skeletons";
import { Skeleton } from "@/shared/ui/skeleton";

/** The Super Administrator can change the limit, so it is read per request; the default shows if it cannot be read. */
async function VerifyPageWithLimit() {
  await connection();
  const limit = await loadVerifyLimit().catch(() => VERIFY_LIMIT_DEFAULT);
  return <AccreditationVerificationPage limit={limit} />;
}

export default function Page() {
  return (
    <Suspense
      fallback={
        <div role="status" aria-busy="true" className="tw:mx-auto tw:flex tw:w-full tw:max-w-xl tw:flex-col tw:gap-4 tw:px-4 tw:py-10">
          <span className="tw:sr-only">Loading…</span>
          <Skeleton className="tw:h-8 tw:w-2/3" />
          <FormSkeleton fields={1} />
        </div>
      }
    >
      <VerifyPageWithLimit />
    </Suspense>
  );
}
