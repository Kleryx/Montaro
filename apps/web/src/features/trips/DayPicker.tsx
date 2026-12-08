'use client';

import { Button, Callout, Dialog, Input } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import { useMemo, useState } from 'react';

import { type DayItem, fetchDayItems } from './api';

function normalize(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

/** A dialog that adds a day from the user's plans and saved trails, with a search box. */
export function DayPicker({
  disabled,
  onPick,
}: {
  disabled: boolean;
  onPick: (item: DayItem) => void;
}) {
  const t = useTranslations('trips');
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState('');
  const items = useQuery({
    queryKey: ['trips', 'day-items'],
    queryFn: ({ signal }) => fetchDayItems(signal),
    enabled: open,
  });
  const shown = useMemo(() => {
    const wanted = normalize(search.trim());
    return (items.data ?? []).filter((item) => normalize(item.name).includes(wanted));
  }, [items.data, search]);

  let body;
  if (items.isPending) {
    body = <p role="status">{t('picker.loading')}</p>;
  } else if (items.isError) {
    body = (
      <Callout variant="critical" title={t('picker.loadFailed')}>
        <Button type="button" variant="secondary" onClick={() => void items.refetch()}>
          {t('picker.retry')}
        </Button>
      </Callout>
    );
  } else if (items.data.length === 0) {
    body = <p>{t('picker.empty')}</p>;
  } else {
    body = (
      <>
        <Input
          type="search"
          label={t('picker.search')}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
        />
        {shown.length === 0 ? (
          <p role="status">{t('picker.noResults')}</p>
        ) : (
          <ul
            aria-label={t('picker.results')}
            className="flex max-h-80 flex-col gap-1 overflow-y-auto"
          >
            {shown.map((item) => (
              <li key={`${item.kind}-${item.id}`}>
                <Button
                  type="button"
                  variant="ghost"
                  className="h-auto min-h-11 w-full justify-start py-2 text-left"
                  onClick={() => {
                    onPick(item);
                    setOpen(false);
                    setSearch('');
                  }}
                >
                  {t(item.kind === 'plan' ? 'day.plan' : 'day.trail', { name: item.name })}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </>
    );
  }

  return (
    <Dialog
      open={open}
      onOpenChange={setOpen}
      title={t('picker.title')}
      description={t('picker.description')}
      closeLabel={t('picker.close')}
      trigger={
        <Button type="button" variant="secondary" className="self-start" disabled={disabled}>
          {t('editor.addDay')}
        </Button>
      }
    >
      <div className="flex flex-col gap-3">{body}</div>
    </Dialog>
  );
}
