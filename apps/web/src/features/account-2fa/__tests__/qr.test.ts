import { describe, expect, it } from 'vitest';

import { encodeQr, qrPath } from '../qr';

const OTPAUTH =
  'otpauth://totp/Montaro%3Aana%40exemplu.ro?secret=KBIH54XCV43ITQOLBD7LDGLYTBUG3RBE&issuer=Montaro&algorithm=SHA1&digits=6&period=30';

describe('encodeQr', () => {
  it('uses version 1 (21 × 21) for a short text', () => {
    expect(encodeQr('a')).toHaveLength(21);
  });

  it('draws the three finder patterns and the timing lines', () => {
    const grid = encodeQr(OTPAUTH);
    expect(grid).not.toBeNull();
    if (!grid) return;
    const size = grid.length;
    expect((size - 17) % 4).toBe(0);
    for (const [x, y] of [
      [0, 0],
      [size - 7, 0],
      [0, size - 7],
    ] as const) {
      expect(grid[y]?.[x]).toBe(true); // corner of the outer ring
      expect(grid[y + 1]?.[x + 1]).toBe(false); // light ring
      expect(grid[y + 3]?.[x + 3]).toBe(true); // centre
    }
    for (let i = 8; i < size - 8; i++) {
      expect(grid[6]?.[i]).toBe(i % 2 === 0);
      expect(grid[i]?.[6]).toBe(i % 2 === 0);
    }
  });

  it('is deterministic and handles non-ASCII text', () => {
    expect(encodeQr(OTPAUTH)).toEqual(encodeQr(OTPAUTH));
    expect(encodeQr('Ș'.repeat(60))).not.toBeNull();
  });

  it('returns null when the text does not fit version 10', () => {
    expect(encodeQr('x'.repeat(213))).not.toBeNull();
    expect(encodeQr('x'.repeat(214))).toBeNull();
  });
});

describe('qrPath', () => {
  it('joins horizontal runs of dark modules', () => {
    expect(
      qrPath([
        [true, true, false],
        [false, true, true],
      ]),
    ).toBe('M0 0h2v1h-2zM1 1h2v1h-2z');
  });
});
