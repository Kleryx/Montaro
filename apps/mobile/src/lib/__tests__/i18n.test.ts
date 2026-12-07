import { loadMessages, resolveLocale } from '../i18n';

describe('resolveLocale', () => {
  it('uses Romanian when the device is Romanian', () => {
    expect(resolveLocale('system', ['ro'])).toBe('ro');
  });

  it('uses English for any other device language', () => {
    expect(resolveLocale('system', ['de'])).toBe('en');
    expect(resolveLocale('system', [])).toBe('en');
    expect(resolveLocale('system', [null])).toBe('en');
  });

  it('lets a manual choice win over the device', () => {
    expect(resolveLocale('en', ['ro'])).toBe('en');
    expect(resolveLocale('ro', ['en'])).toBe('ro');
  });
});

describe('loadMessages', () => {
  it('loads every namespace of the chosen locale only', () => {
    const ro = loadMessages('ro');
    const en = loadMessages('en');
    expect(Object.keys(ro)).toEqual(expect.arrayContaining(['common', 'errors', 'mobile-common']));
    expect(Object.keys(ro).sort()).toEqual(Object.keys(en).sort());
    expect((ro['mobile-common'] as { tabs: { map: string } }).tabs.map).toBe('Hartă');
    expect((en['mobile-common'] as { tabs: { map: string } }).tabs.map).toBe('Map');
  });

  it('ignores files of other locales and non-matching paths', () => {
    const files = Object.assign((id: string) => ({ default: { id } }), {
      keys: () => ['./ro/a.json', './en/a.json', './README.json', './ro/deep/b.json'],
    });
    expect(loadMessages('ro', files)).toEqual({ a: { id: './ro/a.json' } });
  });
});
