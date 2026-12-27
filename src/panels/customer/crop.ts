/** Which square of the picture the circle shows: its middle point and how far it is zoomed in (1 = the whole short side). */
export type CropView = { x: number; y: number; zoom: number };
export type PictureSize = { width: number; height: number };

export const MAX_ZOOM = 4;
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value));

/** Side of the square the circle shows, in picture pixels. */
export const cropSide = (picture: PictureSize, zoom: number) => Math.min(picture.width, picture.height) / zoom;

/** Keeps the square inside the picture, so the circle never shows an empty edge. */
export function clampView(picture: PictureSize, view: CropView): CropView {
  const zoom = clamp(view.zoom, 1, MAX_ZOOM);
  const half = cropSide(picture, zoom) / 2;
  return { zoom, x: clamp(view.x, half, picture.width - half), y: clamp(view.y, half, picture.height - half) };
}

type TouchSpan = { x: number; y: number; gap: number };

/** The middle of the first two fingers on the picture and how far apart they are; one finger has no gap. */
export function touchSpan(touches: ReadonlyMap<number, { x: number; y: number }>): TouchSpan {
  const [one, two = one] = [...touches.values()];
  return { x: (one.x + two.x) / 2, y: (one.y + two.y) / 2, gap: Math.hypot(one.x - two.x, one.y - two.y) };
}

/** Keeps the part of the picture under the fingers there while they move, and enlarges it as much as they move apart. */
export function dragView(picture: PictureSize, view: CropView, circle: { left: number; top: number; width: number }, before: TouchSpan, after: TouchSpan): CropView {
  const zoom = clamp(before.gap > 0 ? view.zoom * (after.gap / before.gap) : view.zoom, 1, MAX_ZOOM);
  const scale = (value: number) => cropSide(picture, value) / (circle.width || 1);
  const middle = { x: circle.left + circle.width / 2, y: circle.top + circle.width / 2 };
  return {
    zoom,
    x: view.x + (before.x - middle.x) * scale(view.zoom) - (after.x - middle.x) * scale(zoom),
    y: view.y + (before.y - middle.y) * scale(view.zoom) - (after.y - middle.y) * scale(zoom),
  };
}

/** Faces sit a little above the middle of a tall picture. */
export function firstView(picture: PictureSize): CropView {
  return clampView(picture, { x: picture.width / 2, y: picture.height * (picture.height > picture.width ? 0.42 : 0.5), zoom: 1 });
}
