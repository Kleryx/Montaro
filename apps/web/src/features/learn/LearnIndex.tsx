import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

import type { Guide } from './content';

export function LearnIndex({ guides }: { guides: Guide[] }) {
  const t = useTranslations('learn');
  return (
    <section className="mx-auto max-w-3xl py-6">
      <h1 className="text-3xl font-bold">{t('title')}</h1>
      <p className="mt-2 text-text-muted">{t('intro')}</p>
      <ul className="mt-6 space-y-3">
        {guides.map((guide) => (
          <li key={guide.slug}>
            <Link
              href={`/learn/${guide.slug}`}
              className="block min-h-11 rounded-lg border border-border p-4 hover:bg-surface-muted"
            >
              <span className="block text-lg font-semibold">{guide.title}</span>
              <span className="mt-1 block text-sm text-text-muted">{guide.description}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
