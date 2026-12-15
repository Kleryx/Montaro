'use client';

import { Callout } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useLocale } from 'next-intl';

import { listTours, toursKey } from '@/features/tours/client';
import { TourCard } from '@/features/tours/ToursPage';
import { Link } from '@/i18n/navigation';
import { ApiError } from '@/lib/api';
import { useSession } from '@/lib/session';

/** Texts of this block, kept here (Romanian and English), next to the component. */
const COPY = {
  ro: {
    title: 'Ture viitoare',
    loading: 'Se încarcă turele…',
    empty: 'Ghidul nu are ture viitoare publicate.',
    failed: 'Nu am putut încărca turele ghidului.',
    login: 'Intră în cont ca să vezi turele ghidului.',
    mine: 'Turele mele',
    all: 'Toate turele cu ghid',
    noPayment: 'Muntaro nu încasează banii și nu garantează turele: prețul se plătește direct ghidului.',
  },
  en: {
    title: 'Upcoming tours',
    loading: 'Loading tours…',
    empty: 'The guide has no upcoming published tours.',
    failed: 'We could not load the tours of this guide.',
    login: 'Sign in to see the tours of this guide.',
    mine: 'My tours',
    all: 'All guided tours',
    noPayment:
      'Muntaro does not collect any money and does not guarantee the tours: the price is paid directly to the guide.',
  },
} as const;

/** The upcoming tours of one guide (`id` is the user id of the guide), on the guide's profile. */
export function GuideTours({ id }: { id: string }) {
  const c = useLocale() === 'en' ? COPY.en : COPY.ro;
  const { user } = useSession();
  const query = useQuery({
    queryKey: [...toursKey, 'guide', id],
    queryFn: ({ signal }) => listTours({ organizerId: id }, signal),
    retry: false,
  });
  const anonymous = query.error instanceof ApiError && query.error.status === 401;
  return (
    <section aria-labelledby="guide-tours" className="flex flex-col gap-3">
      <h2 id="guide-tours" className="text-xl font-semibold">
        {c.title}
      </h2>
      {query.isPending ? <p role="status">{c.loading}</p> : null}
      {anonymous ? <p>{c.login}</p> : null}
      {query.isError && !anonymous ? <Callout variant="critical" title={c.failed} /> : null}
      {query.data && query.data.items.length === 0 ? <p>{c.empty}</p> : null}
      <ul className="flex flex-col gap-3">
        {(query.data?.items ?? []).map((tour) => (
          <li key={tour.id}>
            <TourCard tour={tour} />
          </li>
        ))}
      </ul>
      <p className="text-sm text-text-muted">{c.noPayment}</p>
      <p className="flex flex-wrap gap-4">
        {user?.id === id ? (
          <Link href="/tours/mine" className="inline-flex min-h-11 items-center underline">
            {c.mine}
          </Link>
        ) : null}
        <Link href="/tours" className="inline-flex min-h-11 items-center underline">
          {c.all}
        </Link>
      </p>
    </section>
  );
}
