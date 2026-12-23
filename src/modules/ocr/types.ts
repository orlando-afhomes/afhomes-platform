/**
 * The OCR scan result returned by POST /api/v1/ocr/scan (Salin contract, docs/INTEGRATION.md in PH-ID-OCR).
 * OCR reads printed text to save typing; it is never identity verification.
 */

export type FieldState = "prefill" | "review" | "absent";

export type FieldKey =
  | "surname" | "given_names" | "middle_name" | "birth_date" | "address"
  | "sex" | "nationality" | "id_number" | "id_type";

export type ScanField = {
  value: string | null;
  state: FieldState;
  /** Present for review and absent states; unknown reasons mean a generic "check this". */
  reason?: string;
};

export type QualityFlag = "glare" | "blur" | "dark" | "low_contrast" | "low_resolution";

export type ScanResult = {
  mode?: "profile" | "labels";
  profile?: { id: string; revision: string; detected: "match" | "other_side" | "partial" | "excluded"; enabled: boolean } | null;
  /** A missing key means "nothing to say", never "blank". Unknown keys are ignored. */
  fields: Partial<Record<FieldKey, ScanField>> & Record<string, ScanField | undefined>;
  verification: "not_performed";
  quality: QualityFlag[];
  rotated?: 90 | 180 | 270;
  frame?: { box: [number, number, number, number]; turn: number };
  readability?: { level: "good" | "partial" | "poor"; reasons: string[] };
  fallback?: boolean;
};
