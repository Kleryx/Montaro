import { useTranslations } from 'next-intl';

import { STORAGE_ENTRIES } from './storage';

export function CookieTable() {
  const t = useTranslations('legal');
  return (
    <section aria-labelledby="cookie-table-title" className="mt-8">
      <h2 id="cookie-table-title" className="text-xl font-semibold">
        {t('cookies.tableTitle')}
      </h2>
      <p className="mt-3">{t('cookies.noAnalytics')}</p>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[32rem] border-collapse text-left text-sm">
          <caption className="sr-only">{t('cookies.tableTitle')}</caption>
          <thead>
            <tr className="border-b border-border-strong">
              <th scope="col" className="p-2">
                {t('cookies.columns.name')}
              </th>
              <th scope="col" className="p-2">
                {t('cookies.columns.type')}
              </th>
              <th scope="col" className="p-2">
                {t('cookies.columns.role')}
              </th>
              <th scope="col" className="p-2">
                {t('cookies.columns.duration')}
              </th>
            </tr>
          </thead>
          <tbody>
            {STORAGE_ENTRIES.map((entry) => (
              <tr key={entry.name} className="border-b border-border align-top">
                <th scope="row" className="p-2 font-mono font-medium">
                  {entry.name}
                </th>
                <td className="p-2">{t(`cookies.kinds.${entry.kind}`)}</td>
                <td className="p-2">{t(`cookies.entries.${entry.id}`)}</td>
                <td className="p-2">{t(`cookies.durations.${entry.duration}`)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
