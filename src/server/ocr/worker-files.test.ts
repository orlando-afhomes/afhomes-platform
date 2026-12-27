// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import nextConfig from "../../../next.config";

/** Packages the worker script loads by name. It runs as its own thread, so the build cannot see them. */
function workerPackages(): string[] {
  const root = path.join(process.cwd(), "node_modules/tesseract.js/src/worker-script");
  const files = readdirSync(root, { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".js") && !file.includes("browser"));
  const names = files.flatMap((file) => [...readFileSync(path.join(root, file), "utf8").matchAll(/require\(['"]([^.'"][^'"]*)['"]\)/g)].map((match) => match[1].split("/")[0]));
  return [...new Set(names)].filter((name) => !["fs", "path", "util", "worker_threads", "zlib"].includes(name));
}

describe("ID reader files in the live build", () => {
  it("includes every package the OCR worker loads", () => {
    const included = nextConfig.outputFileTracingIncludes?.["/api/v1/ocr/scan"] ?? [];
    const packages = workerPackages();
    expect(packages).toContain("bmp-js");
    for (const name of packages) expect(included.some((entry) => entry.startsWith(`./node_modules/${name}/`)), name).toBe(true);
  });
});
