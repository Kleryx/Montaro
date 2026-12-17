import { useFormatter, useTranslations } from 'next-intl';

import { ORG_TYPES, type Organization } from './schema';

function ExternalLink({ href, children }: { href: string; children: string }) {
  const t = useTranslations('support-orgs');
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex min-h-11 items-center underline underline-offset-4"
    >
      {children}
      <span className="sr-only"> {t('newTab')}</span>
    </a>
  );
}

/** `/support`: organizațiile montane verificate, cu linkurile lor oficiale. Muntaro nu încasează bani. */
export function SupportOrgs({ organizations }: { organizations: Organization[] }) {
  const t = useTranslations('support-orgs');
  const format = useFormatter();
  return (
    <section className="mx-auto max-w-page p-4 md:p-6">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="mt-2 text-text-muted">{t('notice')}</p>
      {organizations.length === 0 ? (
        <p className="mt-6">{t('empty')}</p>
      ) : (
        ORG_TYPES.map((type) => {
          const items = organizations.filter((org) => org.type === type);
          if (items.length === 0) return null;
          return (
            <section key={type} aria-labelledby={`group-${type}`} className="mt-6">
              <h2 id={`group-${type}`} className="text-xl font-semibold">
                {t(`types.${type}`)}
              </h2>
              <ul className="mt-3 space-y-3">
                {items.map((org) => (
                  <li key={`${org.type}:${org.name}`} className="rounded-md border border-border p-3">
                    <p className="font-semibold">{org.name}</p>
                    <p className="text-sm text-text-muted">
                      {t('verified', {
                        date: format.dateTime(new Date(`${org.verified_at}T00:00:00Z`), {
                          dateStyle: 'medium',
                          timeZone: 'UTC',
                        }),
                      })}
                    </p>
                    <ul className="mt-2 flex flex-wrap gap-x-4">
                      <li>
                        <ExternalLink href={org.website}>{t('website')}</ExternalLink>
                      </li>
                      {org.donation_url ? (
                        <li>
                          <ExternalLink href={org.donation_url}>{t('donate')}</ExternalLink>
                        </li>
                      ) : null}
                    </ul>
                  </li>
                ))}
              </ul>
            </section>
          );
        })
      )}
    </section>
  );
}
