import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

// Vitest runs from apps/web (jsdom gives `import.meta.url` a non-file scheme).
const css = readFileSync(resolve(process.cwd(), 'src/features/map/map.css'), 'utf8');

/** The CSS with comments removed and the one top-level `@layer components { … }` block unwrapped. */
function outsideLayer(source: string): string {
  const code = source.replace(/\/\*[\s\S]*?\*\//g, '');
  const start = code.indexOf('@layer components {');
  if (start === -1) return code;
  let depth = 0;
  for (let i = code.indexOf('{', start); i < code.length; i += 1) {
    if (code[i] === '{') depth += 1;
    if (code[i] === '}') depth -= 1;
    if (depth === 0) return code.slice(0, start) + code.slice(i + 1);
  }
  return code;
}

describe('map.css', () => {
  // Unlayered rules beat Tailwind's `utilities` layer: `.maplibregl-map { position: relative }`
  // would override `absolute inset-0` on the container and leave the map 0 px tall (#443).
  it('keeps every MapLibre rule inside a layer, below the Tailwind utilities', () => {
    expect(css).toContain('@layer components {');
    expect(outsideLayer(css).trim()).toBe('');
  });

  it('still positions the map container and its canvas', () => {
    expect(css).toMatch(/\.maplibregl-map\s*{[^}]*position:\s*relative/);
    expect(css).toMatch(/\.maplibregl-canvas\s*{[^}]*position:\s*absolute/);
  });
});
