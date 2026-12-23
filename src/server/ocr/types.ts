import type { FieldState } from "@/modules/ocr/types";

export type { FieldKey, FieldState, QualityFlag, ScanField, ScanResult } from "@/modules/ocr/types";

/** A text box in image pixels (port of salin/types.Box). */
export class Box {
  constructor(readonly x0: number, readonly y0: number, readonly x1: number, readonly y1: number) {}
  get height(): number { return this.y1 - this.y0; }
  get width(): number { return this.x1 - this.x0; }
}

/** One recognised line. score is 0-100 (engine confidence, not accuracy). Never logged. */
export class Line {
  constructor(readonly text: string, readonly score: number, readonly box: Box | null = null) {}
}

/** A field suggestion as the rule modules build it (same shape as ScanField). */
export type Field = { value: string | null; state: FieldState; reason?: string | null };
export type Fields = Record<string, Field>;
