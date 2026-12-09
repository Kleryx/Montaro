import { create } from 'qrcode';
import { type ReactNode, useMemo } from 'react';
import { View } from 'react-native';

const SIZE = 288;
const QUIET = 4;

/** A QR code drawn with plain views: black modules on white, with the quiet zone, in any theme. */
export function QrView({ text, label }: { text: string; label: string }): ReactNode {
  const rows = useMemo(() => {
    const { modules } = create(text, { errorCorrectionLevel: 'L' });
    const n = modules.size;
    const out: boolean[][] = [];
    for (let y = 0; y < n; y++) {
      const row: boolean[] = [];
      for (let x = 0; x < n; x++) row.push(modules.get(y, x) === 1);
      out.push(row);
    }
    return out;
  }, [text]);
  const cell = Math.max(1, Math.floor(SIZE / (rows.length + QUIET * 2)));
  const pad = cell * QUIET;
  return (
    <View
      accessible
      accessibilityRole="image"
      accessibilityLabel={label}
      style={{ backgroundColor: '#FFFFFF', padding: pad, alignSelf: 'center' }}
    >
      {rows.map((row, y) => (
        <View key={y} style={{ flexDirection: 'row' }}>
          {row.map((dark, x) => (
            <View
              key={x}
              style={{ width: cell, height: cell, backgroundColor: dark ? '#000000' : '#FFFFFF' }}
            />
          ))}
        </View>
      ))}
    </View>
  );
}
