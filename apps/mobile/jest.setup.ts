import mockAsyncStorage from '@react-native-async-storage/async-storage/jest/async-storage-mock';

jest.mock('@react-native-async-storage/async-storage', () => mockAsyncStorage);
jest.mock('@react-native-community/netinfo', () =>
  require('@react-native-community/netinfo/jest/netinfo-mock.js'),
);
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>();
  return {
    getItemAsync: async (key: string) => store.get(key) ?? null,
    setItemAsync: async (key: string, value: string) => void store.set(key, value),
    deleteItemAsync: async (key: string) => void store.delete(key),
  };
});
jest.mock('expo-localization', () => ({ getLocales: jest.fn(() => [{ languageCode: 'en' }]) }));
jest.mock('@/lib/messages-source', () => {
  const fs = require('node:fs') as typeof import('node:fs');
  const path = require('node:path') as typeof import('node:path');
  const root = path.resolve(__dirname, '../../packages/i18n/locales');
  const keys: string[] = [];
  for (const locale of fs.readdirSync(root)) {
    for (const file of fs.readdirSync(path.join(root, locale))) {
      if (file.endsWith('.json')) keys.push(`./${locale}/${file}`);
    }
  }
  const files = Object.assign(
    (id: string) => JSON.parse(fs.readFileSync(path.join(root, id), 'utf8')) as unknown,
    { keys: () => keys },
  );
  return { messageFiles: files };
});
