import { PublicFormPageSkeleton, PublicHeroSkeleton } from "@/panels/public/components/public-skeletons";

export default function Loading() {
  return (
    <div className="site-home">
      <PublicHeroSkeleton actions={false} media={false} />
      <PublicFormPageSkeleton fields={2} />
    </div>
  );
}
