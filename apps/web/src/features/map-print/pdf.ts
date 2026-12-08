import { jsPDF } from 'jspdf';

import type { PdfContent } from './content';
import type { PdfFonts } from './fonts';
import { MARGIN_MM, type Orientation, pageLayout, type PrintScale, scaleBar } from './scale';

const FONT = 'NotoSans';

export interface PrintPdfInput {
  orientation: Orientation;
  scale: PrintScale;
  content: PdfContent;
  fonts: PdfFonts;
  /** One map image (JPEG or PNG data URL) per page. */
  images: readonly string[];
  /** Plain text streams, for tests that read the PDF text. */
  compress?: boolean;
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

  const total = input.images.length;
  const { map } = layout;
  const textWidth = map.width - scaleBar(scale).mm - 8;

  input.images.forEach((image, index) => {
    if (index > 0) doc.addPage('a4', orientation);
    doc.setTextColor(0, 0, 0);

    // Header.
    doc.setFont(FONT, 'bold');
    doc.setFontSize(14);
    const title = doc.splitTextToSize(content.title, map.width) as string[];
    doc.text(title[0] ?? content.title, MARGIN_MM, MARGIN_MM + 5);
    doc.setFont(FONT, 'normal');
    doc.setFontSize(9);
    doc.text(content.subtitle(index + 1, total), MARGIN_MM, MARGIN_MM + 11);

    // Map, framed, with the north arrow.
    doc.addImage(image, imageFormat(image), map.x, map.y, map.width, map.height);
    doc.setDrawColor(0, 0, 0);
    doc.setLineWidth(0.3);
    doc.rect(map.x, map.y, map.width, map.height);
    drawNorth(doc, map.x + map.width - 8, map.y + 8, content.north);

    // Footer.
    const top = map.y + map.height + 5;
    let y = top;
    doc.setFont(FONT, 'normal');
    doc.setFontSize(8.5);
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

    drawScaleBar(doc, map.x + map.width - 2, top - 2, scale, content);
  });
  return doc;
}
