import { Suspense } from "react";
import { SellerCommissionDetails } from "@/panels/admin/pages/seller-commissions";

export const instant = false;

export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return (
    <Suspense>
      <SellerCommissionDetails key={id} sellerId={id} />
    </Suspense>
  );
}
