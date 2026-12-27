// @vitest-environment node
/** The platform steps as the scan runs them: a fake engine stands in for Tesseract; pictures and values are made up. */
import { afterEach, describe, expect, it, vi } from "vitest";
import { assess, Gray, MAX_PIXELS } from "./image";
import * as pipeline from "./pipeline";
import { Line } from "./types";

const { scanAll, scanImage, SECOND_PSM, tesseract } = pipeline;
const plain = (width = 320, height = 200) => new Gray(width, height, new Uint8Array(width * height).fill(128));
/** Reads `first` in the default page mode and `second` in page mode 6; `angle` is what the orientation call answers. */
function fakeEngine(first: string[] = [], second: string[] = [], angle = 0) {
  const sizes: [number, number][] = [];
  const modes: (number | undefined)[] = [];
  const readLines = async (image: Gray, psm?: number) => {
    sizes.push([image.width, image.height]);
    modes.push(psm);
    return (psm === SECOND_PSM ? second : first).map((text) => new Line(text, 90));
  };
  const eng: pipeline.Engine = { NAME: tesseract.NAME, readLines, orientation: async () => [angle, angle ? 9 : 0] };
  return { eng, sizes, modes, secondReads: () => modes.filter((mode) => mode === SECOND_PSM).length };
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

describe("boosted re-read", () => {
  it("never enlarges a very narrow picture past the size a photo may have", async () => {
    for (const [width, height] of [[60, 2600], [1, 2600], [150, 2600]] as const) {
      const { eng, sizes } = fakeEngine();
      const result = await scanAll(plain(width, height), null, eng);
      expect(result.fallback).toBeUndefined();
      for (const [w, h] of sizes) expect(w * h, `${w}x${h}`).toBeLessThanOrEqual(MAX_PIXELS);
    }
  });

  it("still enlarges a small card photo", async () => {
    const { eng, sizes } = fakeEngine();
    await scanAll(plain(), null, eng);
    expect(sizes).toContainEqual([1600, 1000]);
  });
});

describe("auto-crop", () => {
  const W = 1200, H = 900;
  const card = ["UNIFIED MULTI-PURPOSE ID", "CRN 0111-1234567-8", "SURNAME", "SANTOS", "GIVEN NAME", "JUAN"];
  /** A white rectangle on a dark table. */
  function onTable(width: number, height: number): Gray {
    const data = new Uint8Array(W * H).fill(40);
    const left = (W - width) / 2, top = (H - height) / 2;
    for (let y = top; y < top + height; y++) data.fill(220, y * W + left, y * W + left + width);
    return new Gray(W, H, data);
  }
  /** Reads the card only from the whole photo, or only from a crop of it. */
  function engineReading(where: "whole" | "crop") {
    const sizes: string[] = [];
    const eng: pipeline.Engine = {
      NAME: "fake",
      readLines: async (image) => {
        const whole = image.width === W && image.height === H;
        sizes.push(whole ? "whole" : "crop");
        return (whole === (where === "whole") ? card : []).map((text) => new Line(text, 90));
      },
    };
    return { eng, sizes };
  }

  it.each([false, true])("reads only the crop when the crop reads well (probe: %s)", async (probe) => {
    const { eng, sizes } = engineReading("crop");
    const result = await scanAll(onTable(860, 540), null, eng, { probe });
    expect(sizes).toEqual(["crop"]);
    expect(result.fields.id_number?.value).toBe("0111-1234567-8");
    expect(result.frame?.box).not.toEqual([0, 0, 1, 1]);
  });

  it.each([false, true])("falls back to the whole photo when the crop reads nothing (probe: %s)", async (probe) => {
    const { eng, sizes } = engineReading("whole");
    const result = await scanAll(onTable(860, 540), null, eng, { probe });
    expect(sizes).toEqual(["crop", "whole"]);
    expect(result.fields.id_number?.value).toBe("0111-1234567-8");
    expect(result.frame?.box).toEqual([0, 0, 1, 1]);
  });

  it("does not crop to a shape no ID has", async () => {
    const { eng, sizes } = engineReading("whole");
    const result = await scanAll(onTable(620, 600), null, eng);
    expect(sizes).toEqual(["whole"]);
    expect(result.frame?.box).toEqual([0, 0, 1, 1]);
  });
});

describe("blur flag", () => {
  const W = 1000, H = 630;
  /** Dark letter blocks on a light ground, faded by `contrast`; `soft` spreads each edge over many pixels. */
  function printed(contrast: number, soft: boolean): Gray {
    const data = new Uint8Array(W * H);
    for (let y = 0; y < H; y++) {
      for (let x = 0; x < W; x++) {
        const level = soft ? 130 + 50 * Math.sin(x / 14) + 20 * Math.sin(y / 14)
          : y % 42 < 20 && (Math.floor(x / 4) * 7 + Math.floor(y / 4) * 11) % 5 < 2 ? 60 : 200;
        data[y * W + x] = Math.round(128 + contrast * (level - 128));
      }
    }
    return new Gray(W, H, data);
  }

  it("is dropped by the scan for a pale but sharp picture, and kept for a soft one", async () => {
    const pale = lens(printed(0.4, false)), soft = printed(1, true);
    // The engine's own check flags both.
    for (const picture of [pale, soft]) expect((await assess(picture))[1]).toContain("blur");
    expect((await scanImage(pale, fakeEngine().eng)).quality).not.toContain("blur");
    expect((await scanImage(soft, fakeEngine().eng)).quality).toContain("blur");
  });

  /** One light pass of a 3-pixel box blur: what a phone lens does to crisp print. */
  function lens(gray: Gray): Gray {
    const pass = (data: Uint8Array, step: number) => Uint8Array.from(data, (v, i) => Math.round(((data[i - step] ?? v) + v + (data[i + step] ?? v)) / 3));
    return new Gray(W, H, pass(pass(gray.data, 1), W));
  }
});

describe("layout log", () => {
  const card = ["DELA CRUZ, JUAN", "PRN 100141234567", "02 JAN 1990", "12 SAMPLE ST"];
  const logged = async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => undefined);
    await scanImage(plain(), fakeEngine(card).eng);
    return info.mock.calls.map((call) => call.map(String).join(" "));
  };

  it("logs nothing by default, and nothing in production even when switched on", async () => {
    vi.stubEnv("OCR_LAYOUT_LOG", "");
    expect(await logged()).toEqual([]);
    vi.stubEnv("OCR_LAYOUT_LOG", "1");
    vi.stubEnv("NODE_ENV", "production");
    expect(await logged()).toEqual([]);
  });

  it("logs only masked lines when switched on for local testing", async () => {
    vi.stubEnv("OCR_LAYOUT_LOG", "1");
    vi.stubEnv("NODE_ENV", "development");
    const lines = await logged();
    expect(lines).toHaveLength(1);
    expect(lines[0]).toContain("xxxx xxxx, xxxx");
    expect(lines[0]).not.toMatch(/DELA|CRUZ|JUAN|SAMPLE|1990|10014/i);
  });
});

describe("second read in the other page mode", () => {
  it("keeps saying that a date it found may be another date on the card", async () => {
    const postal = ["POSTAL IDENTITY CARD", "PRN 100141234567P", "JUAN REYES SANTOS"];
    const { fields } = await scanAll(plain(), null, fakeEngine(postal, [...postal, "01 DEC 2024"]).eng);
    expect(fields.birth_date).toMatchObject({ value: "2024-12-01", reason: "other_date" });
  });

  it("is not spent on a card that prints no birth date", async () => {
    const prc = ["PROFESSIONAL REGULATION COMMISSION", "LAST NAME", "SANTOS", "FIRST NAME", "JUAN", "REGISTRATION NO. 0123456"];
    const { eng, secondReads } = fakeEngine(prc);
    await scanAll(plain(), null, eng);
    expect(secondReads()).toBe(0);
  });

  it("is not spent on a photo that had to be turned", async () => {
    const upright = ["UNIFIED MULTI-PURPOSE ID", "CRN 0111-1234567-8"];
    const upsideDown = fakeEngine(upright, upright, 180);
    // Nothing is read until the picture is turned.
    let turned = false;
    const readLines = upsideDown.eng.readLines;
    upsideDown.eng.readLines = async (image, psm) => {
      const lines = await readLines(image, psm);
      const out = turned || psm === SECOND_PSM ? lines : [];
      turned = true;
      return out;
    };
    const result = await scanImage(plain(), upsideDown.eng);
    expect(result.rotated).toBe(180);
    expect(result.fields.id_number?.value).toBe("0111-1234567-8");
    expect(upsideDown.secondReads()).toBe(0);
  });
});

describe("scan() as the app calls it", () => {
  it("forwards the quick probe read, and reads in full by default", async () => {
    vi.resetModules();
    const read = vi.fn(async () => ({ fields: {} }));
    vi.doMock("./pipeline", () => ({ scan: read }));
    const { scan } = await import("./index");
    const photo = new Uint8Array([1]);
    await scan(photo, "image/jpeg", { probe: true });
    expect(read).toHaveBeenLastCalledWith(photo, "image/jpeg", null, undefined, { probe: true });
    await scan(photo, "image/jpeg", { enabled: ["ph.passport"] });
    expect(read).toHaveBeenLastCalledWith(photo, "image/jpeg", ["ph.passport"], undefined, { probe: false });
    vi.doUnmock("./pipeline");
  });
});
