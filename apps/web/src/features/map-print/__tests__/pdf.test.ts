import { readFileSync } from 'node:fs';
import path from 'node:path';

import { createTranslator } from 'next-intl';
import { describe, expect, it } from 'vitest';

import { loadMessages } from '@/i18n/messages';
import { FULL, MINIMAL } from '@/features/trail-page/__tests__/fixtures';
import type { TrailDetail } from '@/features/trail-page/api';

import { attributionTexts, pdfContent } from '../content';
import { type PdfFonts, toBase64 } from '../fonts';
import { buildPrintPdf } from '../pdf';
import type { Orientation, PrintScale } from '../scale';

/** An 8 × 8 grey JPEG standing in for the map image. */
const IMAGE =
  'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAIAAgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwD1SiiisTA//9k=';

const MAP_ATTRIBUTION = ['© OpenStreetMap contributors', '© OpenMapTiles'];

function font(name: string): string {
  const file = path.resolve(import.meta.dirname, '../fonts', name);
  return toBase64(new Uint8Array(readFileSync(file)));
}

const FONTS: PdfFonts = { regular: font('NotoSans-Regular.ttf'), bold: font('NotoSans-Bold.ttf') };

function makePdf(
  trail: TrailDetail,
  options: {
    locale?: 'ro' | 'en';
    pages?: number;
    scale?: PrintScale;
    orientation?: Orientation;
  } = {},
): string {
  const locale = options.locale ?? 'ro';
  const t = createTranslator({
    locale,
    messages: loadMessages(locale),
    namespace: 'map-print',
  });
  const content = pdfContent({
    trail,
    scale: options.scale ?? 25_000,
    mapAttribution: MAP_ATTRIBUTION,
    locale,
    t: (key, values) => t(key as never, values as never),
    formatNumber: (value, numberOptions) =>
      new Intl.NumberFormat(locale === 'ro' ? 'ro-RO' : 'en-GB', numberOptions).format(value),
    formatDate: () => (locale === 'ro' ? '8 decembrie 2026' : '8 December 2026'),
    generatedAt: new Date('2026-12-08T09:00:00Z'),
  });
  const doc = buildPrintPdf({
    orientation: options.orientation ?? 'portrait',
    scale: options.scale ?? 25_000,
    content,
    fonts: FONTS,
    images: Array.from({ length: options.pages ?? 1 }, () => IMAGE),
    compress: false,
  });
  return doc.output();
}

/**
 * The text of the PDF, page by page: the embedded font writes glyph ids, which the font's
 * ToUnicode map turns back into characters (what a PDF reader does when copying text).
 */
function extractText(pdf: string): string[] {
  const map = new Map<string, string>();
  for (const block of pdf.matchAll(/beginbfchar\s*([\s\S]*?)endbfchar/g)) {
    for (const [, glyph, unicode] of (block[1] ?? '').matchAll(/<([0-9a-f]+)><([0-9a-f]+)>/gi)) {
      map.set(
        (glyph ?? '').toLowerCase(),
        String.fromCodePoint(...(unicode?.match(/.{4}/g) ?? []).map((u) => parseInt(u, 16))),
      );
    }
  }
  const decode = (hex: string) =>
    (hex.match(/.{4}/g) ?? []).map((glyph) => map.get(glyph.toLowerCase()) ?? '?').join('');
  const pages: string[] = [];
  for (const stream of pdf.matchAll(/stream\r?\n([\s\S]*?)endstream/g)) {
    const body = stream[1] ?? '';
    if (!body.includes(' Tj')) continue;
    const lines = [...body.matchAll(/<([0-9a-fA-F]+)> Tj/g)].map((match) => decode(match[1] ?? ''));
    pages.push(lines.join('\n'));
  }
  return pages;
}

describe('buildPrintPdf', () => {
  it('has the attribution, the emergency numbers and the statistics', () => {
    const pages = extractText(makePdf(FULL));
    expect(pages).toHaveLength(1);
    const text = pages[0] ?? '';
    expect(text).toContain(FULL.name);
    expect(text).toContain('Scara 1:25.000 · Pagina 1 din 1');
    expect(text).toContain('Lungime: 9,8 km');
    expect(text).toContain('Urcare: 1.100 m');
    expect(text).toContain('Coborâre: 150 m');
    expect(text).toContain('Durată estimată: 4 h 0 min');
    expect(text).toContain('Marcaj: bandă roșie');
    expect(text).toContain('112');
    expect(text).toContain('Salvamont 0725 826 668');
    expect(text).toContain('Generat la 8 decembrie 2026');
    expect(text).toContain('© OpenStreetMap contributors');
    expect(text).toContain('© OpenMapTiles');
    expect(text).toContain('1 km');
    expect(text).not.toMatch(/sigur|fără pericol|garantat/i);
  });

  it('writes "necunoscut" for missing values, never 0', () => {
    const text = extractText(makePdf(MINIMAL)).join('\n');
    expect(text).toContain('Lungime: necunoscut');
    expect(text).toContain('Urcare: necunoscut');
    expect(text).toContain('Coborâre: necunoscut');
    expect(text).toContain('Durată estimată: necunoscut');
    expect(text).toContain('Marcaj: necunoscut');
    expect(text).not.toMatch(/: 0 m/);
  });

  it('repeats the header and footer on every page, in English too', () => {
    const pdf = makePdf(FULL, {
      locale: 'en',
      pages: 3,
      scale: 50_000,
      orientation: 'landscape',
    });
    expect(pdf.match(/\/Type \/Page\b/g)).toHaveLength(3);
    const pages = extractText(pdf);
    expect(pages).toHaveLength(3);
    pages.forEach((text, index) => {
      expect(text).toContain(`Scale 1:50,000 · Page ${index + 1} of 3`);
      expect(text).toContain('Length: 9.8 km');
      expect(text).toContain('Single emergency number 112');
      expect(text).toContain('© OpenStreetMap contributors');
      expect(text).toContain('2 km');
    });
    // A4 landscape: 841.89 × 595.28 pt.
    const media = /\/MediaBox \[0 0 ([\d.]+) ([\d.]+)\]/.exec(pdf);
    expect(Number(media?.[1])).toBeCloseTo(841.89, 1);
    expect(Number(media?.[2])).toBeCloseTo(595.28, 1);
  });
});

describe('attributionTexts', () => {
  it('removes repeats and always names OpenStreetMap', () => {
    expect(attributionTexts(['© OpenMapTiles'], ['© OpenMapTiles'])).toEqual([
      '© OpenStreetMap contributors',
      '© OpenMapTiles',
    ]);
    expect(
      attributionTexts(['© OpenStreetMap contributors'], ['© OpenStreetMap contributors (ODbL)']),
    ).toEqual(['© OpenStreetMap contributors', '© OpenStreetMap contributors (ODbL)']);
  });
});
