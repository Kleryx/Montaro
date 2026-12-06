import { existsSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, it } from 'vitest';

const componentsDir = path.resolve(__dirname, '..');
const components = readdirSync(componentsDir)
  .filter((file) => /^[A-Z]\w+\.tsx$/.test(file) && file !== 'Field.tsx')
  .map((file) => file.replace('.tsx', ''));

describe('Storybook', () => {
  it('găsește toate cele 22 de componente', () => {
    expect(components).toHaveLength(22);
  });

  it.each(components)('%s are story și test', (name) => {
    expect(existsSync(path.join(componentsDir, 'stories', `${name}.stories.tsx`))).toBe(true);
    expect(existsSync(path.join(componentsDir, '__tests__', `${name}.test.tsx`))).toBe(true);
  });
});
