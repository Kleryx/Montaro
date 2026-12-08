import { qrMatrix, qrPath } from './qr';

/** A QR code as inline SVG (no canvas, so it renders on the server and prints sharply). */
export function QrCode({ text, label }: { text: string; label: string }) {
  const matrix = qrMatrix(text);
  const quiet = 2;
  const full = matrix.size + quiet * 2;
  return (
    <svg
      role="img"
      aria-label={label}
      viewBox={`0 0 ${full} ${full}`}
      shapeRendering="crispEdges"
      data-qr-text={text}
      className="h-full w-full"
    >
      <rect width={full} height={full} fill="#ffffff" />
      <path transform={`translate(${quiet} ${quiet})`} d={qrPath(matrix)} fill="#000000" />
    </svg>
  );
}
