import boldFontUrl from "dejavu-fonts-ttf/ttf/DejaVuSansCondensed-Bold.ttf?url";
import regularFontUrl from "dejavu-fonts-ttf/ttf/DejaVuSansCondensed.ttf?url";
import type { jsPDF } from "jspdf";
import { formatDate, formatDateTime } from "../../lib/preferences";
import type { GeneratedReport } from "./api";

/**
 * A generated report as a real PDF file: the report itself, drawn from its
 * data, with every column and row, its headings on every page and page
 * numbers. Not a printout of the web page, which could only ever show what
 * fitted on screen.
 */

const FONT = "DejaVu";
const MARGIN = 12;
const PAPER = { portrait: { width: 210, height: 297 }, landscape: { width: 297, height: 210 } };

/** Sizes tried, largest first, until every column fits across the page. */
const TEXT_SIZES = [9, 8.5, 8, 7.5, 7, 6.5, 6, 5.5];
const CELL_PADDING = 1.6;
/** No column needs to be wider than this before its text wraps. */
const WIDEST_COLUMN = 48;

const INK: [number, number, number] = [41, 24, 58];
const MUTED: [number, number, number] = [106, 92, 123];
const IMPERIAL: [number, number, number] = [50, 20, 76];
const GOLD: [number, number, number] = [236, 174, 48];
const LINE: [number, number, number] = [221, 212, 232];
const STRIPE: [number, number, number] = [249, 246, 252];

/** The PDF library's own fonts can't write names like "Łukasz", so it's given one that can. */
async function fontData(url: string): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error("Couldn't load the PDF font.");
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function cellText(value: string | number | null | undefined): string {
  return value === null || value === undefined || value === "" ? "—" : String(value);
}

const isNumeric = (text: string) => /^[-−]?[£$€]?\s?[\d,]+(\.\d+)?\s?%?$/.test(text);

/** How wide each column would like to be, and the narrowest it can go without splitting a word. */
function columnWidths(doc: jsPDF, headings: string[], rows: string[][], size: number) {
  doc.setFontSize(size);
  return headings.map((heading, i) => {
    const measure = (text: string, style: "bold" | "normal") => {
      doc.setFont(FONT, style);
      return doc.getTextWidth(text);
    };
    const widest = (parts: (text: string) => string[]) =>
      Math.max(
        ...parts(heading).map((part) => measure(part, "bold")),
        ...rows.flatMap((row) => parts(row[i]).map((part) => measure(part, "normal"))),
      );
    const cap = (width: number) => Math.min(width, WIDEST_COLUMN) + CELL_PADDING * 2;
    return { ideal: cap(widest((text) => text.split("\n"))), least: cap(widest((text) => text.split(/\s+/))) };
  });
}

const total = (widths: number[]) => widths.reduce((sum, width) => sum + width, 0);

/** Portrait if the report sits comfortably in it, otherwise landscape, in the largest text that fits. */
function chooseLayout(doc: jsPDF, headings: string[], rows: string[][]) {
  const room = { portrait: PAPER.portrait.width - MARGIN * 2, landscape: PAPER.landscape.width - MARGIN * 2 };

  const atFullSize = columnWidths(doc, headings, rows, TEXT_SIZES[0]);
  if (total(atFullSize.map((w) => w.ideal)) <= room.portrait * 1.15 && total(atFullSize.map((w) => w.least)) <= room.portrait) {
    return { orientation: "portrait" as const, size: TEXT_SIZES[0] };
  }

  const size =
    TEXT_SIZES.find((candidate) => {
      const widths = columnWidths(doc, headings, rows, candidate);
      return total(widths.map((w) => w.least)) <= room.landscape * 0.9 && total(widths.map((w) => w.ideal)) <= room.landscape * 1.5;
    }) ?? TEXT_SIZES[TEXT_SIZES.length - 1];
  return { orientation: "landscape" as const, size };
}

export interface ReportPdfDetails {
  organisation: string | null;
  branch: string | null;
  client: string | null;
}

/** Builds the report's PDF and downloads it. */
export async function downloadReportPdf(report: GeneratedReport, details: ReportPdfDetails): Promise<void> {
  // Only fetched the first time someone downloads a report.
  const [{ jsPDF }, { autoTable }, regular, bold] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
    fontData(regularFontUrl),
    fontData(boldFontUrl),
  ]);

  const create = (orientation: "portrait" | "landscape") => {
    const doc = new jsPDF({ orientation, unit: "mm", format: "a4", compress: true, putOnlyUsedFonts: true });
    doc.addFileToVFS("regular.ttf", regular);
    doc.addFont("regular.ttf", FONT, "normal");
    doc.addFileToVFS("bold.ttf", bold);
    doc.addFont("bold.ttf", FONT, "bold");
    return doc;
  };

  const headings = report.columns.map((column) => column.label);
  const rows = report.rows.map((row) => report.columns.map((column) => cellText(row[column.key])));
  const { orientation, size } = chooseLayout(create("portrait"), headings, rows);

  const doc = create(orientation);
  const { width, height } = PAPER[orientation];
  const period = `${formatDate(report.filters.from)} to ${formatDate(report.filters.to)}`;
  doc.setProperties({ title: `${report.title}, ${period}`, author: details.organisation ?? "CareNexa360", creator: "CareNexa360" });

  // The heading, at the top of the first page.
  let y = MARGIN + 3;
  if (details.organisation) {
    doc.setFont(FONT, "bold").setFontSize(9).setTextColor(...MUTED);
    doc.text(details.organisation, MARGIN, y);
    y += 7;
  }
  doc.setFont(FONT, "bold").setFontSize(17).setTextColor(...IMPERIAL);
  const title: string[] = doc.splitTextToSize(report.title, width - MARGIN * 2);
  doc.text(title, MARGIN, y);
  y += title.length * 6.5;
  doc.setFont(FONT, "normal").setFontSize(9).setTextColor(...INK);
  const summary: string[] = doc.splitTextToSize(
    [
      period,
      details.branch ?? "All branches",
      details.client ?? "All clients",
      `${report.rows.length} record${report.rows.length === 1 ? "" : "s"}`,
    ].join("   ·   "),
    width - MARGIN * 2,
  );
  doc.text(summary, MARGIN, y);
  y += summary.length * 4.2;
  doc.setDrawColor(...GOLD).setLineWidth(0.8).line(MARGIN, y, width - MARGIN, y);
  y += 5;

  if (rows.length === 0) {
    doc.setFontSize(10).setTextColor(...MUTED);
    doc.text("Nothing was found for this report and these dates.", MARGIN, y + 4);
  } else {
    autoTable(doc, {
      head: [headings],
      body: rows,
      startY: y,
      margin: { top: MARGIN + 6, right: MARGIN, bottom: MARGIN + 6, left: MARGIN },
      showHead: "everyPage",
      // A row moves to the next page whole, unless it's longer than a page.
      rowPageBreak: "avoid",
      theme: "plain",
      styles: {
        font: FONT,
        fontSize: size,
        cellPadding: CELL_PADDING,
        overflow: "linebreak",
        valign: "top",
        textColor: INK,
        lineColor: LINE,
        lineWidth: { bottom: 0.2 },
      },
      headStyles: { fillColor: IMPERIAL, textColor: 255, fontStyle: "bold", valign: "middle", lineWidth: 0 },
      alternateRowStyles: { fillColor: STRIPE },
      didParseCell: (cell) => {
        // Columns of figures line up on the right, heading included.
        const column = rows.map((row) => row[cell.column.index]).filter((text) => text !== "—");
        if (column.length > 0 && column.every(isNumeric)) cell.cell.styles.halign = "right";
      },
    });
  }

  // Page numbers, and the report's name on every page after the first.
  const pages = doc.getNumberOfPages();
  const footer = ["Confidential", details.organisation, `Created ${formatDateTime(report.generated_at)}`].filter(Boolean).join("   ·   ");
  for (let page = 1; page <= pages; page++) {
    doc.setPage(page);
    doc.setFont(FONT, "normal").setFontSize(7.5).setTextColor(...MUTED);
    if (page > 1) doc.text(`${report.title}   ·   ${period}`, MARGIN, MARGIN + 2);
    doc.text(footer, MARGIN, height - MARGIN + 3);
    doc.text(`Page ${page} of ${pages}`, width - MARGIN, height - MARGIN + 3, { align: "right" });
  }

  doc.save(`${report.key}_${report.filters.from}_to_${report.filters.to}.pdf`);
}
