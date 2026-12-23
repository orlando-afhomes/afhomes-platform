import { createContext } from "react";
import { formatShare } from "./chart-model";
import { formatValue, graphColor, type GraphData, type GraphType } from "./graph-model";

/** Records one image download. Graphs offer the download only where a screen provides this. */
export const GraphImageContext = createContext<((entry: { report: string; rowCount: number }) => Promise<void>) | null>(null);

const STYLES = ["fill", "stroke", "stroke-width", "stroke-dasharray", "stroke-linecap", "stroke-linejoin", "opacity", "font-size", "font-weight", "text-anchor", "dominant-baseline"];
const PAD = 24;
const FONT = "system-ui, Segoe UI, Arial, sans-serif";

/** The drawing as standalone SVG: theme colors and classes are written in as plain values. */
export function styledMarkup(svg: SVGSVGElement): string {
  const copy = svg.cloneNode(true) as SVGSVGElement;
  const originals = [...svg.querySelectorAll("*")];
  [...copy.querySelectorAll("*")].forEach((node, index) => {
    const computed = getComputedStyle(originals[index]);
    node.setAttribute("style", STYLES.map((name) => `${name}:${computed.getPropertyValue(name)}`).filter((rule) => !rule.endsWith(":")).join(";"));
    node.removeAttribute("class");
  });
  copy.removeAttribute("class");
  copy.setAttribute("xmlns", "http://www.w3.org/2000/svg");
  copy.setAttribute("font-family", FONT);
  return new XMLSerializer().serializeToString(copy);
}

/** A canvas cannot read CSS variables. */
function resolved(color: string): string {
  const name = /var\((--[\w-]+)\)/.exec(color)?.[1];
  return name ? getComputedStyle(document.documentElement).getPropertyValue(name).trim() || "#64737f" : color;
}

/** Legend entries: the series names, or for a pie each slice with its value and share. */
function legend(data: GraphData, type: GraphType) {
  if (type !== "pie") return data.series.length > 1 ? data.series.map((series) => ({ color: series.color, text: series.label })) : [];
  const slices = data.categories.map((category, index) => ({ ...category, value: data.series[0].values[index] ?? 0 })).filter((slice) => slice.value > 0);
  const total = slices.reduce((sum, slice) => sum + slice.value, 0);
  return slices.map((slice, index) => ({ color: slice.color ?? graphColor(index), text: `${slice.label}: ${formatValue(slice.value, data.format)} (${formatShare(slice.value, total)})` }));
}

/** A PNG of one graph with its title and legend, for pasting into a slide. Made in the browser; nothing is uploaded. */
export async function graphImage(svg: SVGSVGElement, title: string, description: string, data: GraphData, type: GraphType): Promise<Blob> {
  const width = Number(svg.getAttribute("width"));
  const height = Number(svg.getAttribute("height"));
  const entries = legend(data, type);
  const canvas = document.createElement("canvas");
  const context = canvas.getContext("2d");
  if (!context) throw new Error("This browser cannot make the image.");
  context.font = `13px ${FONT}`;
  const pageWidth = Math.max(width, 480, ...entries.map((entry) => context.measureText(entry.text).width + 20)) + PAD * 2;

  const places: { x: number; y: number }[] = [];
  let x = PAD;
  let y = PAD + 52;
  for (const entry of entries) {
    const space = context.measureText(entry.text).width + 36;
    // A pie lists one slice per line; series names share a line while they fit.
    if (x > PAD && (type === "pie" || x + space > pageWidth - PAD)) {
      x = PAD;
      y += 20;
    }
    places.push({ x, y });
    x += space;
  }
  const top = (entries.length ? y + 16 : PAD + 40);

  const picture = new Image();
  await new Promise<void>((done, fail) => {
    picture.onload = () => done();
    picture.onerror = () => fail(new Error("The graph could not be turned into an image."));
    picture.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(styledMarkup(svg))}`;
  });

  const scale = 2;
  canvas.width = pageWidth * scale;
  canvas.height = (top + height + PAD) * scale;
  context.scale(scale, scale);
  context.fillStyle = "#ffffff";
  context.fillRect(0, 0, pageWidth, top + height + PAD);
  context.fillStyle = "#1c2b3a";
  context.font = `600 18px ${FONT}`;
  context.fillText(title, PAD, PAD + 16);
  context.font = `13px ${FONT}`;
  context.fillStyle = "#40505f";
  context.fillText(description, PAD, PAD + 36);
  entries.forEach((entry, index) => {
    context.fillStyle = resolved(entry.color);
    context.fillRect(places[index].x, places[index].y - 9, 10, 10);
    context.fillStyle = "#1c2b3a";
    context.fillText(entry.text, places[index].x + 16, places[index].y);
  });
  context.drawImage(picture, (pageWidth - width) / 2, top, width, height);
  return new Promise((done, fail) => canvas.toBlob((blob) => (blob ? done(blob) : fail(new Error("The image could not be saved."))), "image/png"));
}
