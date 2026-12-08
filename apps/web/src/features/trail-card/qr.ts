import QRCode from 'qrcode';

export interface QrMatrix {
  size: number;
  /** True when the module at column `x`, row `y` is dark. */
  isDark: (x: number, y: number) => boolean;
}

/** QR code modules for `text`, with medium error correction. */
export function qrMatrix(text: string): QrMatrix {
  const qr = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const { size, data } = qr.modules;
  return { size, isDark: (x, y) => data[y * size + x] === 1 };
}

/** One SVG path (a unit square per dark module) for the matrix. */
export function qrPath(matrix: QrMatrix): string {
  const parts: string[] = [];
  for (let y = 0; y < matrix.size; y += 1) {
    let x = 0;
    while (x < matrix.size) {
      if (!matrix.isDark(x, y)) {
        x += 1;
        continue;
      }
      const start = x;
      while (x < matrix.size && matrix.isDark(x, y)) x += 1;
      parts.push(`M${start} ${y}h${x - start}v1h${-(x - start)}z`);
    }
  }
  return parts.join('');
}
