import { jsPDF } from 'jspdf';

import type { PdfContent } from './content';
import type { PdfFonts } from './fonts';
import type { MapBox, MapPoint } from './pages';
import { MARGIN_MM, type Orientation, pageLayout, type PrintScale, scaleBar } from './scale';

const FONT = 'NotoSans';

export interface PrintPdfInput {
  orientation: Orientation;
  scale: PrintScale;
  content: PdfContent;
  fonts: PdfFonts;
  /** One map image (JPEG or PNG data URL) per detail page. */
  images: readonly string[];
  /** The first sheet: the whole trail, with the detail pages as numbered boxes. */
  overview?: { image: string; boxes: readonly MapBox[]; ends: Ends } | null;
  /** Start and finish on each detail page (null when off that page), in CSS px of the map. */
  ends?: readonly Ends[];
  /** Plain text streams, for tests that read the PDF text. */
  compress?: boolean;
}

export interface Ends {
  start: MapPoint | null;
  end: MapPoint | null;
}

/** A filled disc with a letter, for the start and the finish. */
function drawEnd(doc: jsPDF, x: number, y: number, letter: string, rgb: [number, number, number]) {
  doc.setFillColor(...rgb);
  doc.setDrawColor(255, 255, 255);
  doc.setLineWidth(0.6);
  doc.circle(x, y, 2.8, 'FD');
  doc.setTextColor(255, 255, 255);
  doc.setFont(FONT, 'bold');
  doc.setFontSize(8);
  doc.text(letter, x, y + 1, { align: 'center' });
  doc.setTextColor(0, 0, 0);
}

function imageFormat(dataUrl: string): 'JPEG' | 'PNG' {
  return dataUrl.startsWith('data:image/png') ? 'PNG' : 'JPEG';
}

/** A north arrow in the top-right corner of the map, on a white disc. */
function drawNorth(doc: jsPDF, x: number, y: number, label: string) {
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.3);
  doc.circle(x, y, 5, 'FD');
  doc.setFillColor(0, 0, 0);
  doc.triangle(x, y - 4, x - 1.8, y + 0.5, x + 1.8, y + 0.5, 'F');
  doc.setFont(FONT, 'bold');
  doc.setFontSize(7);
  doc.text(label, x, y + 3.6, { align: 'center' });
}

/** Graphic scale bar: four black and white blocks, "0" and the length below. */
function drawScaleBar(
  doc: jsPDF,
  right: number,
  top: number,
  scale: PrintScale,
  content: PdfContent,
) {
  const bar = scaleBar(scale);
  const left = right - bar.mm;
  const block = bar.mm / 4;
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.2);
  for (let index = 0; index < 4; index += 1) {
    if (index % 2 === 0) doc.setFillColor(0, 0, 0);
    else doc.setFillColor(255, 255, 255);
    doc.rect(left + index * block, top, block, 2, 'FD');
  }
  doc.setFont(FONT, 'normal');
  doc.setFontSize(7);
  doc.text('0', left, top + 5, { align: 'center' });
  doc.text(content.scaleBarLabel, right, top + 5, { align: 'center' });
  doc.setFont(FONT, 'bold');
  doc.setFontSize(9);
  doc.text(content.scale, left + bar.mm / 2, top + 9.5, { align: 'center' });
}

/** The PDF, one A4 page per map image, every page with the full header and footer. */
export function buildPrintPdf(input: PrintPdfInput): jsPDF {
  const { content, orientation, scale } = input;
  const layout = pageLayout(orientation);
  const doc = new jsPDF({
    orientation,
    unit: 'mm',
    format: 'a4',
    compress: input.compress ?? true,
  });
  doc.addFileToVFS('NotoSans-Regular.ttf', input.fonts.regular);
  doc.addFont('NotoSans-Regular.ttf', FONT, 'normal');
  doc.addFileToVFS('NotoSans-Bold.ttf', input.fonts.bold);
  doc.addFont('NotoSans-Bold.ttf', FONT, 'bold');
  doc.setProperties({ title: content.title, creator: 'Montaro' });

  const { map } = layout;
  const textWidth = map.width - scaleBar(scale).mm - 8;
  const mm = map.width / layout.mapPx.width;
  const inside = (point: MapPoint | null) =>
    point !== null &&
    point.x >= 0 &&
    point.y >= 0 &&
    point.x <= layout.mapPx.width &&
    point.y <= layout.mapPx.height;

  const sheets = [
    ...(input.overview
      ? [{ kind: 'overview' as const, image: input.overview.image, ends: input.overview.ends }]
      : []),
    ...input.images.map((image, index) => ({
      kind: 'detail' as const,
      image,
      ends: input.ends?.[index] ?? { start: null, end: null },
    })),
  ];
  const total = sheets.length;

  sheets.forEach((sheet, index) => {
    if (index > 0) doc.addPage('a4', orientation);
    doc.setTextColor(0, 0, 0);

    // Header.
    doc.setFont(FONT, 'bold');
    doc.setFontSize(14);
    const title = doc.splitTextToSize(content.title, map.width) as string[];
    doc.text(title[0] ?? content.title, MARGIN_MM, MARGIN_MM + 5);
    doc.setFont(FONT, 'normal');
    doc.setFontSize(9);
    doc.text(
      sheet.kind === 'overview'
        ? content.overviewSubtitle(total)
        : content.subtitle(index + 1, total),
      MARGIN_MM,
      MARGIN_MM + 11,
    );

    // Map, framed, with the north arrow.
    doc.addImage(sheet.image, imageFormat(sheet.image), map.x, map.y, map.width, map.height);

    // On the overview, each detail page as a numbered box.
    if (sheet.kind === 'overview' && input.overview) {
      input.overview.boxes.forEach((box, i) => {
        const x = map.x + Math.max(0, box.x) * mm;
        const y = map.y + Math.max(0, box.y) * mm;
        const w = Math.min(box.width * mm, map.x + map.width - x);
        const h = Math.min(box.height * mm, map.y + map.height - y);
        doc.setDrawColor(30, 70, 160);
        doc.setLineWidth(0.5);
        doc.setLineDashPattern([2, 1.2], 0);
        doc.rect(x, y, w, h);
        doc.setLineDashPattern([], 0);
        doc.setFillColor(30, 70, 160);
        doc.rect(x, y, 7, 5.5, 'F');
        doc.setTextColor(255, 255, 255);
        doc.setFont(FONT, 'bold');
        doc.setFontSize(8.5);
        doc.text(String(i + (input.overview ? 2 : 1)), x + 3.5, y + 4, { align: 'center' });
        doc.setTextColor(0, 0, 0);
      });
    }
    if (inside(sheet.ends.start)) {
      drawEnd(
        doc,
        map.x + sheet.ends.start!.x * mm,
        map.y + sheet.ends.start!.y * mm,
        content.startLetter,
        [31, 138, 59],
      );
    }
    if (inside(sheet.ends.end)) {
      drawEnd(
        doc,
        map.x + sheet.ends.end!.x * mm,
        map.y + sheet.ends.end!.y * mm,
        content.endLetter,
        [198, 40, 40],
      );
    }

    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.3);
    doc.rect(map.x, map.y, map.width, map.height);
    drawNorth(doc, map.x + map.width - 8, map.y + 8, content.north);

    // Footer.
    const top = map.y + map.height + 5;
    let y = top;
    doc.setFont(FONT, 'normal');
    doc.setFontSize(8.5);
    if (sheet.kind === 'overview') {
      for (const line of doc.splitTextToSize(content.overviewLegend, textWidth) as string[]) {
        doc.text(line, MARGIN_MM, y);
        y += 4;
      }
    }
    for (const line of doc.splitTextToSize(content.stats, textWidth) as string[]) {
      doc.text(line, MARGIN_MM, y);
      y += 4;
    }
    doc.text(content.marking, MARGIN_MM, y);
    y += 4;
    doc.setFont(FONT, 'bold');
    for (const line of doc.splitTextToSize(content.emergency, textWidth) as string[]) {
      doc.text(line, MARGIN_MM, y);
      y += 4;
    }
    doc.setFont(FONT, 'normal');
    doc.setFontSize(7);
    doc.text(content.generated, MARGIN_MM, y);
    y += 3.2;
    // The full attribution, on as many lines as it needs (the bottom margin leaves room).
    for (const line of doc.splitTextToSize(content.attribution, textWidth) as string[]) {
      doc.text(line, MARGIN_MM, y);
      y += 3.2;
    }

    // The overview is not at a fixed scale, so it has no scale bar.
    if (sheet.kind === 'detail') drawScaleBar(doc, map.x + map.width - 2, top - 2, scale, content);
  });
  return doc;
}
