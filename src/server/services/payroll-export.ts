import "server-only";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export type PayrollExportFormat = "csv" | "xlsx" | "pdf" | "print";
export type PayrollExportDocument = {
  title: string;
  subtitle: string;
  columns: readonly string[];
  rows: readonly (readonly (string | number)[])[];
  draft?: boolean;
  /** Extra titled tables for CSV and Excel: a new block in CSV, a new sheet in Excel. PDF and print ignore them. */
  sheet?: string;
  more?: readonly { sheet: string; columns: readonly string[]; rows: readonly (readonly (string | number)[])[] }[];
};
type ExportResult = { body: Uint8Array<ArrayBuffer> | string; contentType: string; extension: string };

const draftLabel = "DRAFT — NOT FOR PAYMENT";

function csvField(value: string | number): string {
  const text = typeof value === "string" && /^[\s\p{Cc}\p{Cf}]*[=+@\-\t\r\n]/u.test(value.normalize("NFKC"))
    ? `'${value}` : String(value);
  return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

function escapeHtml(value: string | number): string {
  const entities: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
  return String(value).replace(/[&<>"']/g, (character) => entities[character]);
}

function printHtml({ title, subtitle, columns, rows, draft }: PayrollExportDocument): string {
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
<style>
@page { size: A4 ${columns.length > 5 ? "landscape" : "portrait"}; margin: 12mm; }
body { font: 12px Arial, sans-serif; color: #172528; }
table { border-collapse: collapse; width: 100%; }
th, td { border: 1px solid #aaa; padding: 6px; text-align: left; vertical-align: top; white-space: pre-wrap; overflow-wrap: anywhere; }
th { background: #eef3f1; } tr { break-inside: avoid; } thead { display: table-header-group; }
</style></head><body>
<h1>${escapeHtml(title)}</h1><p>${escapeHtml(subtitle)}</p>
<table><thead>${draft ? `<tr><td colspan="${columns.length}"><strong>${draftLabel}</strong></td></tr>` : ""}<tr>${columns.map((value) => `<th scope="col">${escapeHtml(value)}</th>`).join("")}</tr></thead>
<tbody>${rows.map((row) => `<tr>${row.map((value) => `<td>${escapeHtml(value)}</td>`).join("")}</tr>`).join("")}</tbody></table>
</body></html>`;
}

// Read the fonts as plain files. A module resolve would make the bundler try to compile a .woff file;
// next.config.ts `outputFileTracingIncludes` ships these files with the export route.
const fontPath = (file: string) => join(/* turbopackIgnore: true */ process.cwd(), "node_modules", "@fontsource", "noto-sans", "files", file);

async function pdfBytes({ title, subtitle, columns, rows, draft }: PayrollExportDocument): Promise<Uint8Array<ArrayBuffer>> {
  const [{ PDFDocument, PageSizes, rgb }, { default: fontkit }, latin, extended] = await Promise.all([
    import("pdf-lib"),
    import("@pdf-lib/fontkit"),
    readFile(fontPath("noto-sans-latin-400-normal.woff")),
    readFile(fontPath("noto-sans-latin-ext-400-normal.woff")),
  ]);
  const pdf = await PDFDocument.create();
  pdf.setTitle(draft ? `${draftLabel} — ${title}` : title);
  pdf.registerFontkit(fontkit);
  const fonts = await Promise.all([latin, extended].map((bytes) => pdf.embedFont(Uint8Array.from(bytes), { subset: true })));
  const characterSets = fonts.map((font) => new Set(font.getCharacterSet()));
  const margin = 32;
  const padding = 5;
  const dense = columns.length > 10;
  const fontSize = dense ? 8 : 9;
  const lineHeight = dense ? 11 : 13;
  const [shortSide, longSide] = PageSizes.A4;
  const [width, height] = columns.length > 5 ? [longSide, shortSide] : [shortSide, longSide];
  const contentWidth = width - margin * 2;
  const capacity = Math.floor(contentWidth / (dense ? 64 : 72));
  const indexes = columns.map((_, index) => index);
  const bands = [indexes.slice(0, capacity)];
  for (let start = capacity; start < indexes.length; start += capacity - 1) {
    bands.push([0, ...indexes.slice(start, start + capacity - 1)]);
  }

  function fontFor(character: string) {
    const point = character.codePointAt(0) ?? 0;
    const font = fonts[characterSets.findIndex((set) => set.has(point))];
    if (!font) throw new Error("The PDF font cannot display some export text. Use Excel or CSV instead.");
    return font;
  }

  function wrap(value: string | number, maxWidth: number, size: number): string[] {
    const lines: string[] = [];
    for (const paragraph of String(value).normalize("NFC").replace(/\r\n?/g, "\n").split("\n")) {
      let line = "";
      let used = 0;
      for (const character of paragraph.replace(/[^\S\n]/g, " ")) {
        const characterWidth = fontFor(character).widthOfTextAtSize(character, size);
        if (line && used + characterWidth > maxWidth) {
          lines.push(line);
          line = "";
          used = 0;
        }
        line += character;
        used += characterWidth;
      }
      lines.push(line);
    }
    return lines;
  }

  function draw(page: import("pdf-lib").PDFPage, text: string, x: number, y: number, size: number) {
    const runs: { font: (typeof fonts)[number]; text: string }[] = [];
    for (const character of text) {
      const font = fontFor(character);
      const last = runs.at(-1);
      if (last?.font === font) last.text += character;
      else runs.push({ font, text: character });
    }
    for (const run of runs) {
      page.drawText(run.text, { x, y, size, font: run.font });
      x += run.font.widthOfTextAtSize(run.text, size);
    }
  }

  for (const [bandIndex, band] of bands.entries()) {
    const cellWidth = contentWidth / Math.max(band.length, 1);
    const headings = band.map((index) => wrap(columns[index], cellWidth - 2 * padding, fontSize));
    const headingHeight = Math.max(1, ...headings.map((cell) => cell.length)) * lineHeight + 2 * padding;
    const details = bands.length > 1 ? `${subtitle} — Column group ${bandIndex + 1} of ${bands.length}` : subtitle;
    const headerLines = [
      ...wrap(title, contentWidth, 16).map((line) => ({ line, size: 16 })),
      ...wrap(details, contentWidth, fontSize).map((line) => ({ line, size: fontSize })),
      ...(draft ? [{ line: draftLabel, size: 11 }] : []),
    ];

    function startPage() {
      const page = pdf.addPage([width, height]);
      let y = height - margin;
      for (const { line, size } of headerLines) {
        y -= size;
        draw(page, line, margin, y, size);
        y -= 5;
      }
      if (y - headingHeight - margin < lineHeight + 2 * padding) throw new Error("The payroll export heading is too long for the PDF page.");
      page.drawRectangle({ x: margin, y: y - headingHeight, width: contentWidth, height: headingHeight, color: rgb(0.92, 0.95, 0.93) });
      headings.forEach((cell, column) => cell.forEach((text, line) =>
        draw(page, text, margin + column * cellWidth + padding, y - padding - fontSize - line * lineHeight, fontSize)));
      return { page, y: y - headingHeight };
    }

    let current = startPage();
    const firstRowY = current.y;
    const available = () => Math.floor((current.y - margin - 2 * padding) / lineHeight);
    for (const row of rows) {
      const cells = band.map((index) => wrap(row[index] ?? "", cellWidth - 2 * padding, fontSize));
      const lines = Math.max(1, ...cells.map((cell) => cell.length));
      // Keep ordinary rows together, but split a single page-long row if needed.
      if (lines > available() && current.y !== firstRowY) current = startPage();
      for (let offset = 0; offset < lines;) {
        if (available() < 1) current = startPage();
        const count = Math.min(available(), lines - offset);
        cells.forEach((cell, column) => cell.slice(offset, offset + count).forEach((text, line) =>
          draw(current.page, text, margin + column * cellWidth + padding, current.y - padding - fontSize - line * lineHeight, fontSize)));
        current.y -= count * lineHeight + 2 * padding;
        current.page.drawLine({ start: { x: margin, y: current.y }, end: { x: width - margin, y: current.y }, thickness: 0.3 });
        offset += count;
      }
    }
  }

  const pages = pdf.getPages();
  pages.forEach((page, index) => draw(page, `Page ${index + 1} of ${pages.length}`, margin, 16, fontSize));
  return Uint8Array.from(await pdf.save());
}

export async function renderPayrollExport(format: PayrollExportFormat, document: PayrollExportDocument): Promise<ExportResult> {
  if (format === "print") return { body: printHtml(document), contentType: "text/html; charset=utf-8", extension: "html" };
  if (format === "pdf") return { body: await pdfBytes(document), contentType: "application/pdf", extension: "pdf" };

  const { title, subtitle, columns, rows, draft } = document;
  const metadata = [[title], [subtitle], ...(draft ? [[draftLabel]] : [])];
  const tables = [{ sheet: document.sheet ?? "Payroll", columns, rows }, ...(document.more ?? [])];
  const table = [...metadata, ...tables.flatMap((part, index) => [
    ...(tables.length > 1 ? [...(index ? [[""]] : []), [part.sheet]] : []), part.columns, ...part.rows,
  ])];
  if (format === "csv") {
    return { body: `\uFEFF${table.map((row) => row.map(csvField).join(",")).join("\r\n")}\r\n`, contentType: "text/csv; charset=utf-8", extension: "csv" };
  }
  const { default: writeXlsxFile } = await import("write-excel-file/node");
  const sheets = tables.map((part) => ({ sheet: part.sheet, data: [...metadata, part.columns, ...part.rows].map((row, index) => row.map((value) => ({
    value,
    // A formula-like string is stored as a literal string, not as an Excel formula.
    type: typeof value === "number" ? Number : String,
    fontWeight: index === metadata.length ? "bold" as const : undefined,
  }))) }));
  const body = await writeXlsxFile(sheets, { fontFamily: "Arial" }).toBuffer();
  return { body: Uint8Array.from(body), contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", extension: "xlsx" };
}
