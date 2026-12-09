/** Normalizes a Romanian or international phone number; returns null when it is not valid. */
export function normalizePhone(input: string): string | null {
  const compact = input.trim().replace(/[\s().-]/g, '');
  if (compact === '' || !/^\+?\d+$/.test(compact)) return null;
  const digits = compact.startsWith('+') ? compact.slice(1) : compact;
  if (compact.startsWith('+')) {
    if (digits.startsWith('40')) return /^40[2-37]\d{8}$/.test(digits) ? `+${digits}` : null;
    return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  }
  if (digits.startsWith('0040')) {
    const national = digits.slice(2);
    return /^40[2-37]\d{8}$/.test(national) ? `+${national}` : null;
  }
  if (digits.startsWith('00')) {
    const international = digits.slice(2);
    return /^[1-9]\d{7,14}$/.test(international) ? `+${international}` : null;
  }
  // Romanian national format: 07xxxxxxxx (mobile) or 02xxxxxxxx / 03xxxxxxxx (landline).
  return /^0[2-37]\d{8}$/.test(digits) ? `+40${digits.slice(1)}` : null;
}
