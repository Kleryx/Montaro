import { useTranslations } from 'next-intl';

import { Link } from '@/i18n/navigation';

export default function NotFound() {
  const t = useTranslations('common');
  return (
    <section className="space-y-4">
      <h1 className="text-2xl font-semibold">{t('states.notFound')}</h1>
      <Link href="/" className="inline-flex min-h-11 items-center underline">
        {t('actions.backHome')}
      </Link>
    </section>
  );
}
