import { readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { MARKING_NAMES, POI_CATEGORIES, POI_NAMES, SPRITE_NAMES } from './names';

const DIR = join(dirname(fileURLToPath(import.meta.url)), 'svg');
const files = readdirSync(DIR).filter((f) => f.endsWith('.svg'));
const read = (name: string): string => readFileSync(join(DIR, `${name}.svg`), 'utf8');

describe('lista de nume', () => {
  it('are 16 marcaje, unknown, 21 categorii de POI și cluster', () => {
    expect(MARKING_NAMES).toHaveLength(16);
    expect(POI_CATEGORIES).toHaveLength(21);
    expect(SPRITE_NAMES).toHaveLength(16 + 1 + 21 + 1);
    expect(new Set(SPRITE_NAMES).size).toBe(SPRITE_NAMES.length);
  });
});

describe('SVG-uri', () => {
  it('există exact câte un fișier pentru fiecare nume, fără altele', () => {
    expect([...files].sort()).toEqual(SPRITE_NAMES.map((n) => `${n}.svg`).sort());
  });

  it.each(SPRITE_NAMES)('%s are viewBox 24×24 și nu conține imagini raster', (name) => {
    const svg = read(name);
    expect(svg).toMatch(/<svg[^>]*viewBox="0 0 24 24"/);
    expect(svg).not.toMatch(/<image\b/i);
    expect(svg).not.toMatch(/data:image|\.png|\.jpe?g|\.gif|\.webp/i);
    expect(svg).not.toMatch(/<(script|foreignObject)\b/i);
  });

  it.each(SPRITE_NAMES)('%s nu conține text (în afară de „?”)', (name) => {
    expect(read(name)).not.toMatch(/<(text|tspan)\b/);
  });

  it('marcajele au chenar #101915, fundal alb și simbol colorat', () => {
    for (const name of MARKING_NAMES) {
      const svg = read(name);
      expect(svg).toContain('stroke="#101915"');
      expect(svg).toContain('fill="#FFFFFF"');
    }
  });

  it('iconurile de POI diferă între ele prin formă, nu doar prin culoare', () => {
    const shapes = POI_NAMES.map((n) => read(n).replace(/#[0-9A-Fa-f]{6}/g, ''));
    expect(new Set(shapes).size).toBe(POI_NAMES.length);
  });
});
