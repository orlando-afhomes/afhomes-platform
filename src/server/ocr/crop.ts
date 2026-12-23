/**
 * Auto-crop: find the ID card in a photo and warp it flat. A pure TypeScript version of the
 * OpenCV steps in salin/preprocess.py (find_card, crop_card): blur, edge map, dilate, the largest
 * outline covering at least 20% of the photo, simplified to four corners, then a perspective warp.
 * No OpenCV and no native code. One extra check: the four sides must lie on visible edges, so a
 * cluttered background is never mistaken for a card. Any doubt returns null and the scan reads the
 * whole photo, as before.
 */
import { Gray } from "./image";

export type Point = [number, number];
/** Corners tl, tr, br, bl in pixels of the photo. */
export type Quad = [Point, Point, Point, Point];

const WORK = 800; // longest side used for finding the card, as in Python
const LOW = 40, HIGH = 120; // edge thresholds (Canny 40/120 in Python)

function shrink(g: Gray): { small: Gray; scale: number } {
  const scale = WORK / Math.max(g.width, g.height);
  if (scale >= 1) return { small: g, scale: 1 };
  const w = Math.max(1, Math.round(g.width * scale)), h = Math.max(1, Math.round(g.height * scale));
  const out = new Uint8Array(w * h);
  const fx = g.width / w, fy = g.height / h;
  for (let y = 0; y < h; y++) { // area average
    const y0 = Math.floor(y * fy), y1 = Math.max(y0 + 1, Math.floor((y + 1) * fy));
    for (let x = 0; x < w; x++) {
      const x0 = Math.floor(x * fx), x1 = Math.max(x0 + 1, Math.floor((x + 1) * fx));
      let sum = 0;
      for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) sum += g.data[yy * g.width + xx]!;
      out[y * w + x] = Math.round(sum / ((y1 - y0) * (x1 - x0)));
    }
  }
  return { small: new Gray(w, h, out), scale };
}

/** 5x5 Gaussian (binomial 1 4 6 4 1), borders clamped. */
function blur(g: Gray): Float32Array {
  const { width: w, height: h, data } = g;
  const k = [1, 4, 6, 4, 1];
  const tmp = new Float32Array(w * h), out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -2; i <= 2; i++) s += k[i + 2]! * data[y * w + Math.min(w - 1, Math.max(0, x + i))]!;
    tmp[y * w + x] = s / 16;
  }
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -2; i <= 2; i++) s += k[i + 2]! * tmp[Math.min(h - 1, Math.max(0, y + i)) * w + x]!;
    out[y * w + x] = s / 16;
  }
  return out;
}

/** Edge map: Sobel L1 magnitude with hysteresis (weak edges kept only when touching strong ones), then 3x3 dilation. */
function edges(px: Float32Array, w: number, h: number): Uint8Array {
  const mag = new Float32Array(w * h);
  for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) {
    const i = y * w + x;
    const gx = px[i - w + 1]! + 2 * px[i + 1]! + px[i + w + 1]! - px[i - w - 1]! - 2 * px[i - 1]! - px[i + w - 1]!;
    const gy = px[i + w - 1]! + 2 * px[i + w]! + px[i + w + 1]! - px[i - w - 1]! - 2 * px[i - w]! - px[i - w + 1]!;
    mag[i] = Math.abs(gx) + Math.abs(gy);
  }
  const edge = new Uint8Array(w * h);
  const stack: number[] = [];
  for (let i = 0; i < w * h; i++) if (mag[i]! >= HIGH) { edge[i] = 1; stack.push(i); }
  while (stack.length) {
    const i = stack.pop()!, x = i % w, y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      const j = ny * w + nx;
      if (!edge[j] && mag[j]! >= LOW) { edge[j] = 1; stack.push(j); }
    }
  }
  const out = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!edge[y * w + x]) continue;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const nx = x + dx, ny = y + dy;
      if (nx >= 0 && ny >= 0 && nx < w && ny < h) out[ny * w + nx] = 1;
    }
  }
  return out;
}

const cross = (o: Point, a: Point, b: Point) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

/** Convex hull (monotone chain), counter-clockwise in screen terms. */
function hull(points: Point[]): Point[] {
  const p = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  if (p.length < 3) return p;
  const lower: Point[] = [], upper: Point[] = [];
  for (const q of p) { while (lower.length >= 2 && cross(lower[lower.length - 2]!, lower[lower.length - 1]!, q) <= 0) lower.pop(); lower.push(q); }
  for (const q of p.reverse()) { while (upper.length >= 2 && cross(upper[upper.length - 2]!, upper[upper.length - 1]!, q) <= 0) upper.pop(); upper.push(q); }
  return lower.slice(0, -1).concat(upper.slice(0, -1));
}

const area = (poly: Point[]) => Math.abs(poly.reduce((s, p, i) => { const q = poly[(i + 1) % poly.length]!; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2;
const dist = (a: Point, b: Point) => Math.hypot(a[0] - b[0], a[1] - b[1]);

function segDist(p: Point, a: Point, b: Point): number {
  const l = dist(a, b);
  return l === 0 ? dist(p, a) : Math.abs(cross(a, b, p)) / l;
}

/** Douglas-Peucker on an open polyline. */
function simplifyOpen(pts: Point[], eps: number): Point[] {
  if (pts.length < 3) return pts;
  let far = 0, idx = 0;
  for (let i = 1; i < pts.length - 1; i++) { const d = segDist(pts[i]!, pts[0]!, pts[pts.length - 1]!); if (d > far) { far = d; idx = i; } }
  if (far <= eps) return [pts[0]!, pts[pts.length - 1]!];
  return simplifyOpen(pts.slice(0, idx + 1), eps).slice(0, -1).concat(simplifyOpen(pts.slice(idx), eps));
}

/** Closed polygon simplification like cv2.approxPolyDP(closed=True): split at the two farthest points. */
function simplifyClosed(poly: Point[], eps: number): Point[] {
  let a = 0, b = 0, far = -1;
  for (let i = 0; i < poly.length; i++) for (let j = i + 1; j < poly.length; j++) {
    const d = dist(poly[i]!, poly[j]!);
    if (d > far) { far = d; a = i; b = j; }
  }
  const first = poly.slice(a, b + 1), second = poly.slice(b).concat(poly.slice(0, a + 1));
  return simplifyOpen(first, eps).slice(0, -1).concat(simplifyOpen(second, eps).slice(0, -1));
}

/** Share of points along the quad's sides that have an edge pixel within 2 px. */
function sideSupport(quad: Point[], edge: Uint8Array, w: number, h: number): number {
  let hit = 0, total = 0;
  for (let s = 0; s < 4; s++) {
    const a = quad[s]!, b = quad[(s + 1) % 4]!;
    const n = Math.max(8, Math.round(dist(a, b) / 3));
    for (let i = 0; i <= n; i++) {
      const x = Math.round(a[0] + ((b[0] - a[0]) * i) / n), y = Math.round(a[1] + ((b[1] - a[1]) * i) / n);
      total++;
      search: for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx >= 0 && ny >= 0 && nx < w && ny < h && edge[ny * w + nx]) { hit++; break search; }
      }
    }
  }
  return total ? hit / total : 0;
}

/** Corners (tl, tr, br, bl, photo pixels) of the largest card-like quadrilateral, or null. */
export function findCard(gray: Gray): Quad | null {
  const { small, scale } = shrink(gray);
  const w = small.width, h = small.height;
  if (w < 32 || h < 32) return null;
  const edge = edges(blur(small), w, h);

  // Outlines: 8-connected groups of edge pixels; each keeps its leftmost and rightmost pixel per row.
  const seen = new Uint8Array(w * h);
  const groups: Array<{ outline: Point[]; hullArea: number }> = [];
  const stack: number[] = [];
  for (let start = 0; start < w * h; start++) {
    if (!edge[start] || seen[start]) continue;
    const minX = new Map<number, number>(), maxX = new Map<number, number>();
    seen[start] = 1; stack.push(start);
    while (stack.length) {
      const i = stack.pop()!, x = i % w, y = (i - x) / w;
      if (!minX.has(y) || x < minX.get(y)!) minX.set(y, x);
      if (!maxX.has(y) || x > maxX.get(y)!) maxX.set(y, x);
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const nx = x + dx, ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (edge[j] && !seen[j]) { seen[j] = 1; stack.push(j); }
      }
    }
    if (minX.size < 20) continue;
    const pts: Point[] = [];
    for (const [y, x] of minX) pts.push([x, y], [maxX.get(y)!, y]);
    const outline = hull(pts);
    groups.push({ outline, hullArea: area(outline) });
  }
  groups.sort((a, b) => b.hullArea - a.hullArea);

  const areaMin = 0.2 * w * h;
  let best: Point[] | null = null;
  for (const g of groups.slice(0, 5)) {
    if (g.hullArea < areaMin) break;
    const perimeter = g.outline.reduce((s, p, i) => s + dist(p, g.outline[(i + 1) % g.outline.length]!), 0);
    const approx = simplifyClosed(g.outline, 0.02 * perimeter);
    if (approx.length === 4 && area(approx) >= 0.9 * g.hullArea && sideSupport(approx, edge, w, h) >= 0.6) { best = approx; break; }
  }
  if (!best) return null;

  // Order tl, tr, br, bl (as Python: smallest/largest x+y, smallest/largest y-x), back in photo pixels.
  const full = best.map(([x, y]) => [x / scale, y / scale] as Point);
  const sum = full.map((p) => p[0] + p[1]), diff = full.map((p) => p[1] - p[0]);
  const pick = (vals: number[], max: boolean) => full[vals.indexOf(max ? Math.max(...vals) : Math.min(...vals))]!;
  const quad: Quad = [pick(sum, false), pick(diff, false), pick(sum, true), pick(diff, true)];
  if (new Set(quad).size !== 4) return null;
  const wid = Math.max(dist(quad[0], quad[1]), dist(quad[3], quad[2]));
  const hei = Math.max(dist(quad[0], quad[3]), dist(quad[1], quad[2]));
  if (Math.min(wid, hei) < 120 || Math.max(wid, hei) < 200) return null;
  if (wid * hei > 0.85 * gray.width * gray.height) return null; // the card already fills the photo
  return quad;
}

/** Solve the 8x8 system for the homography mapping each `from` point to its `to` point. */
function homography(from: Point[], to: Point[]): number[] {
  const a: number[][] = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = from[i]!, [u, v] = to[i]!;
    a.push([x, y, 1, 0, 0, 0, -u * x, -u * y, u]);
    a.push([0, 0, 0, x, y, 1, -v * x, -v * y, v]);
  }
  for (let c = 0; c < 8; c++) { // Gaussian elimination with partial pivoting
    let p = c;
    for (let r = c + 1; r < 8; r++) if (Math.abs(a[r]![c]!) > Math.abs(a[p]![c]!)) p = r;
    [a[c], a[p]] = [a[p]!, a[c]!];
    const d = a[c]![c]!;
    if (Math.abs(d) < 1e-12) throw new Error("degenerate quad");
    for (let k = c; k < 9; k++) a[c]![k]! /= d;
    for (let r = 0; r < 8; r++) {
      if (r === c) continue;
      const f = a[r]![c]!;
      for (let k = c; k < 9; k++) a[r]![k]! -= f * a[c]![k]!;
    }
  }
  return [...a.map((row) => row[8]!), 1];
}

/** The card warped flat (bilinear), its size the longer of each pair of opposite sides. */
export function cropCard(gray: Gray, quad: Quad): Gray {
  const wid = Math.round(Math.max(dist(quad[0], quad[1]), dist(quad[3], quad[2])));
  const hei = Math.round(Math.max(dist(quad[0], quad[3]), dist(quad[1], quad[2])));
  const rect: Point[] = [[0, 0], [wid - 1, 0], [wid - 1, hei - 1], [0, hei - 1]];
  const m = homography(rect, quad); // output pixel -> photo pixel
  const { width: W, height: H, data } = gray;
  const out = new Uint8Array(wid * hei);
  for (let y = 0; y < hei; y++) for (let x = 0; x < wid; x++) {
    const z = m[6]! * x + m[7]! * y + m[8]!;
    const sx = (m[0]! * x + m[1]! * y + m[2]!) / z, sy = (m[3]! * x + m[4]! * y + m[5]!) / z;
    const x0 = Math.min(W - 1, Math.max(0, Math.floor(sx))), y0 = Math.min(H - 1, Math.max(0, Math.floor(sy)));
    const x1 = Math.min(W - 1, x0 + 1), y1 = Math.min(H - 1, y0 + 1);
    const fx = Math.min(1, Math.max(0, sx - x0)), fy = Math.min(1, Math.max(0, sy - y0));
    const top = data[y0 * W + x0]! * (1 - fx) + data[y0 * W + x1]! * fx;
    const bottom = data[y1 * W + x0]! * (1 - fx) + data[y1 * W + x1]! * fx;
    out[y * wid + x] = Math.round(top * (1 - fy) + bottom * fy);
  }
  return new Gray(wid, hei, out);
}

/** The quad's bounding box as fractions of the photo (x0, y0, x1, y1), as Python reports it. */
export function frameBox(gray: Gray, quad: Quad): [number, number, number, number] {
  const xs = quad.map((p) => p[0]), ys = quad.map((p) => p[1]);
  const r = (v: number) => Math.round(v * 10000) / 10000;
  return [r(Math.max(0, Math.min(...xs) / gray.width)), r(Math.max(0, Math.min(...ys) / gray.height)),
    r(Math.min(1, Math.max(...xs) / gray.width)), r(Math.min(1, Math.max(...ys) / gray.height))];
}
