'use client';

import { Callout } from '@montaro/ui';
import { CONTACTS } from '@montaro/safety-data';
import { useFormatter, useTranslations } from 'next-intl';

/**
 * Official pages, with the date (YYYY-MM-DD) they were checked. The app page was read and the
 * text shown stays close to it; for the territorial PDF only the link was checked. Change a
 * date only after checking the page again.
 */
export const OFFICIAL_PAGES = {
  app: {
    url: 'https://www.salvamontromania.ro/aplicatia-salvamont.php',
    name: 'Salvamont România – Aplicația SALVAMONT',
    readOn: '2026-12-14',
  },
  teams: {
    url: 'https://www.salvamontromania.ro/upload/repartitie-teritoriala-30f.pdf',
    name: 'Salvamont România – Repartiția teritorială (PDF)',
    readOn: '2026-12-14',
  },
} as const;

const CARD = 'flex flex-col gap-1 rounded-md border border-border p-3';
const LINK = 'underline';

/**
 * Where every emergency number and app comes from (#1013). The numbers come from
 * `@montaro/safety-data`; their `verified_at` is set only by a person (#88), so an
 * empty date reads "unknown". Local teams have no checked data in the app: "unknown".
 */
export function ContactSources() {
  const t = useTranslations('emergency');
  const format = useFormatter();
  const day = (iso: string) => {
    const date = new Date(iso.length === 10 ? `${iso}T12:00:00` : iso);
    return Number.isNaN(date.getTime()) ? null : format.dateTime(date, { dateStyle: 'long' });
  };

  return (
    <section aria-labelledby="contact-sources-title" className="flex flex-col gap-3">
      <h2 id="contact-sources-title" className="text-xl font-semibold">
        {t('sources.title')}
      </h2>
      <Callout variant="warning" title={t('sources.warningTitle')}>
        {t('sources.warningText')}
      </Callout>
      <ul className="flex flex-col gap-3">
        {CONTACTS.map((contact) => {
          const verified = contact.verified_at ? day(contact.verified_at) : null;
          return (
            <li key={contact.id} className={CARD}>
              <p className="font-semibold">
                {t(`sources.contacts.${contact.id}`)}:{' '}
                <span className="tabular-nums">{contact.phone}</span>
              </p>
              <p className="text-sm">
                {t('sources.source')}{' '}
                <a href={contact.source_url} rel="noopener noreferrer" target="_blank" className={LINK}>
                  {new URL(contact.source_url).hostname.replace(/^www\./, '')}
                </a>
              </p>
              <p className="text-sm">
                {t('sources.verifiedOn', { date: verified ?? t('sources.unknownDate') })}
                {verified ? null : ` · ${t('sources.notConfirmed')}`}
              </p>
            </li>
          );
        })}
        <li className={CARD}>
          <p className="font-semibold">{t('sources.app.title')}</p>
          <p className="text-sm">{t('sources.app.text')}</p>
          <p className="text-sm">
            {t('sources.source')}{' '}
            <a href={OFFICIAL_PAGES.app.url} rel="noopener noreferrer" target="_blank" className={LINK}>
              {OFFICIAL_PAGES.app.name}
            </a>
            {' · '}
            {t('sources.readOn', { date: day(OFFICIAL_PAGES.app.readOn) ?? t('sources.unknownDate') })}
          </p>
        </li>
        <li className={CARD}>
          <p className="font-semibold">{t('sources.teams.title')}</p>
          <p className="text-sm">{t('sources.teams.text')}</p>
          <p className="text-sm">
            {t('sources.source')}{' '}
            <a
              href={OFFICIAL_PAGES.teams.url}
              rel="noopener noreferrer"
              target="_blank"
              className={LINK}
            >
              {OFFICIAL_PAGES.teams.name}
            </a>
            {' · '}
            {t('sources.linkCheckedOn', {
              date: day(OFFICIAL_PAGES.teams.readOn) ?? t('sources.unknownDate'),
            })}
          </p>
        </li>
      </ul>
    </section>
  );
}
