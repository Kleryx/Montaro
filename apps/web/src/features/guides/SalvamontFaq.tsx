import { Callout } from '@montaro/ui';
import { useTranslations } from 'next-intl';

/**
 * One frequently asked question. Every entry must come from a public official
 * source (Salvamont, STS/112, Jandarmeria Montană, ministere) that was actually
 * read: `sourceUrl` and `verifiedOn` (YYYY-MM-DD) are mandatory. `id` points at
 * the `faq.items.<id>.question` / `.answer` keys in the i18n files.
 */
export type FaqEntry = {
  id: string;
  sourceUrl: string;
  sourceName: string;
  verifiedOn: string;
};

/**
 * Empty on purpose: the official sources could not be read when the section was
 * built, and answers are never written from memory. Entries are added once
 * verified (see the Human-todo of #982).
 */
export const FAQ_ENTRIES: readonly FaqEntry[] = [];

/** The frequently asked questions about Salvamont, with sources, on `/guides`. */
export function SalvamontFaq({ entries = FAQ_ENTRIES }: { entries?: readonly FaqEntry[] }) {
  const t = useTranslations('guides');
  return (
    <section aria-labelledby="salvamont-faq" className="flex flex-col gap-3">
      <h2 id="salvamont-faq" className="text-xl font-bold">
        {t('faq.title')}
      </h2>
      <p>{t('faq.intro')}</p>
      <Callout variant="warning" title={t('faq.warning')} />
      {entries.length === 0 ? (
        <p role="status">{t('faq.pending')}</p>
      ) : (
        <ul className="flex flex-col gap-3">
          {entries.map((entry) => (
            <li key={entry.id} className="rounded-lg border border-border p-3">
              <h3 className="font-semibold">{t(`faq.items.${entry.id}.question`)}</h3>
              <p>{t(`faq.items.${entry.id}.answer`)}</p>
              <p className="text-sm text-text-muted">
                {t('faq.source')}{' '}
                <a href={entry.sourceUrl} rel="noopener noreferrer" className="underline">
                  {entry.sourceName}
                </a>
                {' · '}
                {t('faq.verifiedOn', { date: entry.verifiedOn })}
              </p>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
