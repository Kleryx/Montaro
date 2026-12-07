import base from '@montaro/config/eslint.config.js';

export default [
  { ignores: ['.expo/', 'babel.config.js', 'metro.config.js', 'jest.config.js'] },
  ...base,
];
