import type { PosRow } from "@/modules/stay-points/pos-csv";

export type PosUploadInput = { fileName: string; csv: string; save: boolean };

export type PosUploadRow = PosRow & { customerName: string | null; countedCentavos: number };

/** Rows with an error are never saved; `saved` is 0 for a preview. */
export type PosUploadResult = { rows: PosUploadRow[]; saved: number };
