import base from '@montaro/config/eslint.config.js';

export default [
  { ignores: ['.next/', 'next-env.d.ts', 'playwright-report/', 'test-results/'] },
  ...base,
];
