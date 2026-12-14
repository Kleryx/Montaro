/**
 * A short text on a solid pill, for the label of the selected peak: it stays readable over the
 * other peaks and lines it is drawn on top of. The width is estimated from the text, which is
 * enough for the short names used here.
 */
export function Tag({
  x,
  y,
  anchor,
  children,
  fill,
  color,
  fontSize = 12.5,
}: {
  x: number;
  y: number;
  anchor: 'start' | 'middle' | 'end';
  children: string;
  fill: string;
  color: string;
  fontSize?: number;
}) {
  const width = children.length * fontSize * 0.56 + 16;
  const height = fontSize + 10;
  const left = anchor === 'start' ? x : anchor === 'end' ? x - width : x - width / 2;
  return (
    <g pointerEvents="none">
      <rect x={left} y={y - height / 2} width={width} height={height} rx={height / 2} fill={fill} />
      <text
        x={left + width / 2}
        y={y + fontSize * 0.35}
        textAnchor="middle"
        fontSize={fontSize}
        fontWeight={700}
        fill={color}
      >
        {children}
      </text>
    </g>
  );
}
