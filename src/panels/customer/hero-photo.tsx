import Image from "next/image";

/**
 * The terraces pool. The home skeleton shows it too, so the picture is on the screen before the member's record arrives.
 * A phone shows a small, partly shaded strip, so it gets half the pixels: at full size this one picture took over 3 seconds on mobile data.
 */
export function HeroPhoto() {
  return (
    <div className="member-hero__scene">
      <Image src="/images/site/resort/amenities-w-terraces-pool1.webp" alt="" fill preload sizes="(max-width: 39.99rem) 50vw, 100vw" className="member-hero__photo" />
    </div>
  );
}
