const allowed = [
  '(jest-)?react-native',
  '@react-native(-community)?',
  'expo(nent)?',
  '@expo(nent)?/.*',
  'react-navigation',
  '@react-navigation/.*',
  '@montaro/.*',
  'use-intl',
  '@formatjs/.*',
  'intl-messageformat',
  'standard-navigation',
  'msw',
  '@msw/.*',
  '@mswjs/.*',
  '@open-draft/.*',
  'rettime',
  'until-async',
  'strict-event-emitter',
  'outvariant',
  'headers-polyfill',
  'is-node-process',
  'statuses',
  'path-to-regexp',
  'cookie',
  'graphql',
].join('|');

// pnpm keeps packages under node_modules/.pnpm/<name>/node_modules/<name>.
const transformIgnorePatterns = [`node_modules/(?!\\.pnpm/|(${allowed}))`];
const transformMjs = { '\\.mjs$': ['babel-jest', { presets: ['babel-preset-expo'] }] };
const moduleNameMapper = { '^@/(.*)$': '<rootDir>/src/$1' };

module.exports = {
  projects: [
    {
      // Components and screens: the React Native environment.
      displayName: 'native',
      preset: 'jest-expo',
      setupFilesAfterEnv: ['<rootDir>/jest.setup.ts'],
      moduleNameMapper,
      transform: transformMjs,
      transformIgnorePatterns,
      testPathIgnorePatterns: ['/node_modules/', '/e2e/', 'api\\.test\\.ts$', '/src/db/'],
    },
    {
      // The API client talks to MSW, which needs Node's own fetch (React Native's goes through XHR).
      // The local database tests run the same SQL on better-sqlite3, also in Node.
      displayName: 'node',
      testEnvironment: 'node',
      testMatch: ['<rootDir>/src/lib/__tests__/api.test.ts', '<rootDir>/src/db/__tests__/*.test.ts'],
      setupFilesAfterEnv: ['<rootDir>/jest.setup.node.ts'],
      moduleNameMapper,
      transform: {
        '\\.[mc]?[jt]sx?$': [
          'babel-jest',
          { presets: [['babel-preset-expo', { unstable_transformImportMeta: true }]] },
        ],
      },
      transformIgnorePatterns,
    },
  ],
};
