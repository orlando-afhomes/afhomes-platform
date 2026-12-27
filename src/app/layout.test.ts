import { expect, it, vi } from "vitest";
import RootLayout from "./layout";

const fonts = vi.hoisted(() => {
  const asked: { font: string; preload: boolean; style: string; variable: string }[] = [];
  const load = (font: string) => (options: { preload?: boolean; style?: string; variable: string }) => {
    asked.push({ font, preload: options.preload ?? true, style: String(options.style ?? "normal"), variable: options.variable });
    return { variable: `class${options.variable}` };
  };
  return { asked, load };
});
vi.mock("next/font/google", () => ({ Geist: fonts.load("Geist"), Geist_Mono: fonts.load("Geist Mono"), Source_Serif_4: fonts.load("Source Serif 4") }));

it("preloads only the two fonts every page uses, and still offers the italic and the mono one", () => {
  expect(fonts.asked.filter((font) => font.preload).map((font) => [font.font, font.style])).toEqual([["Geist", "normal"], ["Source Serif 4", "normal"]]);
  expect(fonts.asked.filter((font) => !font.preload).map((font) => [font.font, font.style])).toEqual([["Geist Mono", "normal"], ["Source Serif 4", "italic"]]);
  // A font file is only part of the page while its class is on it.
  for (const { variable } of fonts.asked) expect(RootLayout({ children: null }).props.className).toContain(`class${variable}`);
});
