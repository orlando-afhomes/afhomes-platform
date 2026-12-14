import { strFromU8, unzipSync } from "fflate";
import { PDFDocument, PDFRawStream, decodePDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { renderPayrollExport, type PayrollExportDocument } from "./payroll-export";

const payroll: PayrollExportDocument = {
  title: "September payroll",
  subtitle: "September 2026",
  columns: ["Payee", "Net amount (PHP)"],
  rows: [["Léa Peña", -125.5]],
};

async function binary(format: "xlsx" | "pdf", document: PayrollExportDocument, contentType: string) {
  const result = await renderPayrollExport(format, document);
  expect(result).toMatchObject({ contentType, extension: format });
  if (typeof result.body === "string") throw new Error(`Expected binary ${format}`);
  return result.body;
}

describe("renderPayrollExport", () => {
  it("exports UTF-8 CSV, quotes fields, and neutralizes formula-like text in metadata, headers and rows", async () => {
    const result = await renderPayrollExport("csv", {
      ...payroll,
      title: "=payroll",
      draft: true,
      columns: ["Payee", "＝amount"],
      rows: [["Peña, \"Léa\"\nManila", -125.5], ["  @value", "\ttext"], ["\n=total", " +name"]],
    });
    expect(result).toEqual({
      contentType: "text/csv; charset=utf-8",
      extension: "csv",
      body: "\uFEFF'=payroll\r\nSeptember 2026\r\nDRAFT — NOT FOR PAYMENT\r\nPayee,'＝amount\r\n\"Peña, \"\"Léa\"\"\nManila\",-125.5\r\n'  @value,'\ttext\r\n\"'\n=total\",' +name\r\n",
    });
  });

  it("writes a valid XLSX archive with typed cells, not formulas", async () => {
    const bytes = await binary("xlsx", {
      ...payroll,
      draft: true,
      rows: [["=SUM(2,3)", -125.5], ["Léa Peña", 10]],
    }, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    const archive = unzipSync(bytes);
    const sheet = strFromU8(archive["xl/worksheets/sheet1.xml"]);
    const strings = strFromU8(archive["xl/sharedStrings.xml"]);
    expect(strFromU8(archive["xl/workbook.xml"])).toContain('name="Payroll"');
    expect(sheet).not.toMatch(/<f[\s>]/);
    expect(sheet).toMatch(/<c [^>]*r="A5"[^>]*t="s"[^>]*><v>\d+<\/v><\/c>/);
    expect(sheet).toMatch(/<c [^>]*r="B5"[^>]*><v>-125\.5<\/v><\/c>/);
    expect(strings).toContain("=SUM(2,3)");
    expect(strings).toContain("Léa Peña");
    expect(strings).toContain("DRAFT — NOT FOR PAYMENT");
  });

  it("renders printable HTML with escaped title, subtitle, headers and cells", async () => {
    const result = await renderPayrollExport("print", {
      title: "</title><script>bad()</script>",
      subtitle: "<iframe> & details",
      columns: ["<img src=x>", "Net"],
      rows: [["<svg onload='bad()'>&\"", -125.5]],
      draft: true,
    });
    expect(result).toMatchObject({ extension: "html", contentType: "text/html; charset=utf-8" });
    if (typeof result.body !== "string") throw new Error("Expected HTML");
    const document = new DOMParser().parseFromString(result.body, "text/html");
    expect(document.querySelector("script, iframe, img, svg")).toBeNull();
    expect(document.title).toBe("</title><script>bad()</script>");
    expect(document.querySelector("p")?.textContent).toBe("<iframe> & details");
    expect(document.querySelector("thead th")?.textContent).toBe("<img src=x>");
    expect(document.querySelector("tbody td")?.textContent).toBe("<svg onload='bad()'>&\"");
    expect(document.body.textContent).toContain("DRAFT — NOT FOR PAYMENT");
  });

  it("writes a readable paginated PDF and draws the draft heading and table on continuation pages", async () => {
    const bytes = await binary("pdf", {
      ...payroll,
      draft: true,
      rows: Array.from({ length: 120 }, (_, index) => [`Léa Peña ${index + 1}`, "₱125.50"]),
    }, "application/pdf");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getTitle()).toContain("DRAFT");
    expect(pdf.getPageCount()).toBeGreaterThan(1);
    const pageStreams = pdf.getPages().map((page) => {
      const contents = page.node.Contents()!;
      const refs = "asArray" in contents ? contents.asArray() : [contents];
      return refs.map((ref) => {
        const stream = pdf.context.lookup(ref);
        if (!(stream instanceof PDFRawStream)) throw new Error("Expected a PDF content stream");
        return Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1");
      }).join("\n");
    });
    const textOperators = pageStreams.map((stream) => stream.match(/<[\dA-F]+> Tj/g) ?? []);
    // The title, subtitle, banner and both headings are the same glyphs on each page.
    expect(textOperators[0].length).toBeGreaterThan(5);
    for (const page of textOperators.slice(1)) {
      expect(page.slice(0, 5)).toEqual(textOperators[0].slice(0, 5));
      expect(page.length).toBeGreaterThan(5);
    }
  });

  it("fits all eleven payroll register columns on one landscape PDF page for a single row", async () => {
    const bytes = await binary("pdf", {
      ...payroll,
      columns: ["Leader", "Position", "Status", "BA (PHP)", "PA (PHP)", "PB (PHP)", "Deductions (PHP)", "Adjustments (PHP)", "Net (PHP)", "Paid (PHP)", "Balance (PHP)"],
      rows: [["Léa Peña", "Manager", "Approved", 10, 20, 30, 15, 2, 45, 5, 40]],
    }, "application/pdf");
    const pdf = await PDFDocument.load(bytes);
    expect(pdf.getPageCount()).toBe(1);
    const page = pdf.getPage(0);
    expect(page.getWidth()).toBeGreaterThan(page.getHeight());
  });

  it("omits the draft banner from a final document", async () => {
    const result = await renderPayrollExport("csv", payroll);
    expect(result.body).not.toContain("DRAFT");
  });
});
