'use client';

import { Link } from '@/i18n/navigation';

import { GroupsGate } from '../groups/GroupsGate';
import { CreateTourEntry, MyTours, useTourCopy } from './ToursPage';

/** `/tours/mine`: the tours a guide leads (with the requests to answer) and the ones the person asked a seat on. */
export function MyToursPage() {
  const c = useTourCopy();
  return (
    <GroupsGate next="/tours/mine">
      {() => (
        <div className="mx-auto flex max-w-page flex-col gap-6">
          <Link href="/tours" className="underline">
            {c.title}
          </Link>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h1 className="text-3xl font-bold">{c.mine}</h1>
            <CreateTourEntry />
          </div>
          <MyTours />
        </div>
      )}
    </GroupsGate>
  );
}
