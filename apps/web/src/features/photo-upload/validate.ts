import { ALLOWED_TYPES, type AllowedType, MAX_BYTES } from './api';

export type FileProblem = 'file_too_large' | 'unsupported_media_type';

/** Browsers often leave the type empty for HEIC, so the extension decides then. */
export function detectType(file: { name: string; type: string }): AllowedType | null {
  const declared = file.type.toLowerCase();
  if ((ALLOWED_TYPES as readonly string[]).includes(declared)) return declared as AllowedType;
  if (declared === '' || declared === 'image/heif') {
    const name = file.name.toLowerCase();
    if (/\.(heic|heif)$/.test(name)) return 'image/heic';
    if (declared === '' && /\.jpe?g$/.test(name)) return 'image/jpeg';
    if (declared === '' && name.endsWith('.png')) return 'image/png';
    if (declared === '' && name.endsWith('.webp')) return 'image/webp';
  }
  return null;
}

/** Local checks before anything is sent: type and size (the API checks again). */
export function checkFile(file: File): { type: AllowedType } | { problem: FileProblem } {
  const type = detectType(file);
  if (!type) return { problem: 'unsupported_media_type' };
  if (file.size > MAX_BYTES) return { problem: 'file_too_large' };
  return { type };
}
