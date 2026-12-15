import { getTranslations } from 'next-intl/server';

import { Link } from '@/i18n/navigation';

import { HELP_SECTIONS } from './sections';

const LINK =
  'mt-press inline-flex min-h-11 items-center rounded-full border border-text px-5 font-semibold transition-transform duration-200 hover:-translate-y-0.5 hover:bg-surface focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand motion-reduce:transition-none motion-reduce:hover:transform-none';

/** "How to use the app" (#1241): a short guide of the features that exist, each with a link to its page. */
export async function HelpPage() {
  const t = await getTranslations('help');
  return (
    <main className="mx-auto flex w-full max-w-4xl flex-col gap-8 px-4 py-8 md:py-12">
      <header className="flex flex-col gap-3">
        <h1 className="text-3xl font-bold tracking-[-0.02em] md:text-4xl">{t('title')}</h1>
        <p className="max-w-2xl text-lg text-text-muted">{t('intro')}</p>
      </header>

      <section
        aria-labelledby="help-start-title"
        className="flex flex-col gap-3 rounded-xl border border-border bg-surface-muted p-6"
      >
        <h2 id="help-start-title" className="text-xl font-bold">
          {t('start.title')}
        </h2>
        <p className="max-w-2xl text-text-muted">{t('start.body')}</p>
        <div>
          <Link href="/start" className={LINK}>
            {t('start.link')}
          </Link>
        </div>
      </section>

      <ul aria-label={t('sectionsLabel')} className="flex flex-col gap-4">
        {HELP_SECTIONS.map((section) => (
          <li key={section.id}>
            <section
              id={section.id}
              aria-labelledby={`help-${section.id}-title`}
              className="flex scroll-mt-20 flex-col gap-3 rounded-xl border border-border p-6"
            >
              <div className="flex items-center gap-3">
                <span className="text-brand">{section.icon}</span>
                <h2 id={`help-${section.id}-title`} className="text-xl font-bold">
                  {t(`sections.${section.id}.title`)}
                </h2>
              </div>
              <p className="max-w-2xl text-text-muted">{t(`sections.${section.id}.body`)}</p>
              <div className="flex flex-wrap gap-3">
                {section.links.map((link) => (
                  <Link key={link.href} href={link.href} className={LINK}>
                    {t(`sections.${section.id}.${link.labelKey ?? 'link'}`)}
                  </Link>
                ))}
              </div>
            </section>
          </li>
        ))}
      </ul>

      <p className="max-w-2xl text-sm text-text-muted">{t('note')}</p>
    </main>
  );
}
