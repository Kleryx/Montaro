/**
 * Noto Sans (SIL Open Font License, see `fonts/OFL.txt`): the PDF's standard fonts cannot write
 * ă, ș and ț, so the PDF embeds this font. The files are fetched only when a PDF is made.
 */
export interface PdfFonts {
  /** Base64 TrueType data. */
  regular: string;
  bold: string;
}

const REGULAR_URL = new URL('./fonts/NotoSans-Regular.ttf', import.meta.url);
const BOLD_URL = new URL('./fonts/NotoSans-Bold.ttf', import.meta.url);

export function toBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunk = 0x8000;
  for (let index = 0; index < bytes.length; index += chunk) {
    binary += String.fromCharCode(...bytes.subarray(index, index + chunk));
  }
  return btoa(binary);
}

async function fetchFont(url: URL): Promise<string> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Font request failed: ${response.status}`);
  return toBase64(new Uint8Array(await response.arrayBuffer()));
}

export async function loadPdfFonts(): Promise<PdfFonts> {
  const [regular, bold] = await Promise.all([fetchFont(REGULAR_URL), fetchFont(BOLD_URL)]);
  return { regular, bold };
}
