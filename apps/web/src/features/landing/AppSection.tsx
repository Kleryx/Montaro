import { getTranslations } from 'next-intl/server';

/** The target of "Get the app" (#680): says plainly that the mobile app is coming, with no store links. */
export async function AppSection() {
  const t = await getTranslations('landing');
  return (
    <section
      id="landing-app"
      aria-labelledby="landing-app-title"
      className="flex scroll-mt-20 flex-col gap-3 rounded-xl border border-border bg-surface-muted p-6 md:p-10"
    >
      <span className="w-fit rounded-full border border-text px-3 py-1 text-sm font-semibold">
        {t('app.badge')}
      </span>
      <h2 id="landing-app-title" className="text-3xl font-bold tracking-[-0.02em]">
        {t('app.title')}
      </h2>
      <p className="max-w-2xl text-lg text-text-muted">{t('app.body')}</p>
    </section>
  );
}
