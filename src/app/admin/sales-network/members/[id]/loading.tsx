import { PageContainer } from "@/shared/components/modern/page-container";
import { DetailSkeleton } from "@/shared/components/modern/skeletons";

// Shown at once when a seller page is opened (after Create & Accredit or from the list) while the page itself loads.
// It is the same skeleton the page shows while it looks the seller up, so nothing jumps when the real page arrives.
export default function Loading() {
  return (
    <PageContainer>
      <DetailSkeleton />
    </PageContainer>
  );
}
