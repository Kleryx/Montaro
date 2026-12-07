import type { ConfigContext, ExpoConfig } from 'expo/config';

import packageJson from '../package.json';

const ENV_KEYS = ['EAS_PROJECT_ID', 'EAS_UPDATE_URL'] as const;
const saved: Partial<Record<(typeof ENV_KEYS)[number], string>> = {};

function loadConfig(env: Partial<Record<(typeof ENV_KEYS)[number], string>>): ExpoConfig {
  for (const key of ENV_KEYS) {
    if (env[key] === undefined) Reflect.deleteProperty(process.env, key);
    else process.env[key] = env[key];
  }
  let build: (context: ConfigContext) => ExpoConfig = () => {
    throw new Error('app.config.ts was not loaded');
  };
  jest.isolateModules(() => {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    build = (require('../app.config') as { default: typeof build }).default;
  });
  return build({
    config: {},
    projectRoot: __dirname,
    staticConfigPath: null,
    packageJsonPath: null,
  });
}

beforeAll(() => {
  for (const key of ENV_KEYS) saved[key] = process.env[key];
});

afterAll(() => {
  for (const key of ENV_KEYS) {
    if (saved[key] === undefined) Reflect.deleteProperty(process.env, key);
    else process.env[key] = saved[key];
  }
});

describe('app.config.ts', () => {
  it('takes the version from package.json and ties the runtime version to it', () => {
    const config = loadConfig({});
    expect(config.version).toBe(packageJson.version);
    expect(config.runtimeVersion).toEqual({ policy: 'appVersion' });
  });

  it('reads the EAS project ID and the updates URL from the environment', () => {
    const config = loadConfig({
      EAS_PROJECT_ID: 'test-project-id',
      EAS_UPDATE_URL: 'https://u.expo.dev/test-project-id',
    });
    expect(config.extra?.eas).toEqual({ projectId: 'test-project-id' });
    expect(config.updates?.url).toBe('https://u.expo.dev/test-project-id');
  });

  it('leaves the EAS values out when the environment does not set them', () => {
    const config = loadConfig({ EAS_PROJECT_ID: '  ', EAS_UPDATE_URL: '' });
    expect(config.extra?.eas).toBeUndefined();
    expect(config.updates).toBeUndefined();
  });
});
