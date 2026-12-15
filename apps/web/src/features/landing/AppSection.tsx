import { getTranslations } from 'next-intl/server';

/** A store link is used only if it is a real https address from the configuration (#1177). */
function storeUrl(value: string | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' ? url.toString() : null;
  } catch {
    return null;
  }
}

const BUTTON =
  'mt-press inline-flex min-h-11 min-w-11 items-center gap-2 rounded-full border border-text px-6 font-semibold transition-transform duration-200 hover:-translate-y-0.5 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand motion-reduce:transition-none motion-reduce:hover:transform-none';
const SOON =
  'inline-flex min-h-11 items-center gap-2 rounded-full border border-dashed border-border px-6 font-semibold text-text-muted';

const PHONE = (
  <svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <rect x="7" y="2.5" width="10" height="19" rx="2.5" />
    <path d="M11 18.5h2" />
  </svg>
);

/**
 * The mobile app (#680, #1177): one button per store, each a real link only when its address is in
 * the configuration (`NEXT_PUBLIC_APP_STORE_URL`, `NEXT_PUBLIC_PLAY_STORE_URL`); a store without an
 * address says "coming soon" instead of linking anywhere. Never an invented link.
 */
export async function AppSection() {
  const t = await getTranslations('landing');
  const ios = storeUrl(process.env.NEXT_PUBLIC_APP_STORE_URL);
  const android = storeUrl(process.env.NEXT_PUBLIC_PLAY_STORE_URL);
  const stores = [
    { key: 'ios', url: ios, label: t('appStores.ios'), soon: t('appStores.iosSoon') },
    { key: 'android', url: android, label: t('appStores.android'), soon: t('appStores.androidSoon') },
  ];
  const anySoon = stores.some((store) => !store.url);
  return (
    <section
      id="landing-app"
      aria-labelledby="landing-app-title"
      className="flex scroll-mt-20 flex-col gap-4 rounded-xl border border-border bg-surface-muted p-6 md:p-10"
    >
      {anySoon ? (
        <span className="w-fit rounded-full border border-text px-3 py-1 text-sm font-semibold">
          {t('app.badge')}
        </span>
      ) : null}
      <h2 id="landing-app-title" className="text-3xl font-bold tracking-[-0.02em]">
        {t('appStores.title')}
      </h2>
      <p className="max-w-2xl text-lg text-text-muted">{t('appStores.body')}</p>
      <ul aria-label={t('appStores.list')} className="flex flex-wrap gap-3">
        {stores.map((store) => (
          <li key={store.key}>
            {store.url ? (
              <a href={store.url} rel="noopener noreferrer" className={BUTTON}>
                {PHONE}
                {store.label}
              </a>
            ) : (
              <span className={SOON}>
                {PHONE}
                {store.soon}
              </span>
            )}
          </li>
        ))}
      </ul>
      {anySoon ? <p className="max-w-2xl text-sm text-text-muted">{t('appStores.soonNote')}</p> : null}
    </section>
  );
}
