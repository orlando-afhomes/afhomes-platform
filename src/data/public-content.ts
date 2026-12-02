import { buildProducts } from "@/data/seed/catalog";
import type { PublicVipProduct } from "@/modules/vip/types";
import { seedTierLevels } from "@/modules/vip/tier-levels";

/**
 * Public website content: the approved catalog snapshot. Published Experiences come
 * from the server so publishing and archiving take effect. Promo offers were retired
 * on 2026-11-26, so the public site has no offers source.
 */
export const PUBLIC_VIP_PRODUCTS: PublicVipProduct[] = (() => {
  const levels = seedTierLevels();
  return buildProducts()
    .filter((product) => product.approvalStatus === "approved" && product.status === "active" && product.publiclyListed)
    .map((product) => {
      const level = levels.find((item) => item.id === product.tierLevelId);
      return {
        code: product.code,
        name: product.name,
        tier: level?.name ?? product.tier,
        tierColorKey: level?.colorKey ?? product.tierColorKey ?? "neutral",
        vipDiscountPercent: product.vipDiscountPercent,
        pointsPerCycle: product.pointsPerCycle,
        lifetimePoints: product.lifetimePoints,
        earningCycles: product.earningCycles,
        supplementaryHolders: product.supplementaryHolders,
        benefitsSummary: product.benefitsSummary ?? null,
        imageUrl: product.imageUrl ?? null,
      };
    });
})();
