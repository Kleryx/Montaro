'use client';

import { useTranslations } from 'next-intl';

import { useSavedIds, useToggleSaved } from '@/features/saved-trails/hooks';

/**
 * "Save" in the corner of a landing card (#660), only for signed-in visitors: anonymous ones, or
 * while the saved list is still loading or could not load, see no button. A refusal of the API
 * puts the button back and says so on the card.
 */
export function CardSaveButton({ trailId, name }: { trailId: string; name: string }) {
  const t = useTranslations('landing');
  const { query, anonymous } = useSavedIds();
  const toggle = useToggleSaved();
  if (anonymous || !query.data) return null;

  const saved = query.data.ids.includes(trailId);
  const failed = toggle.isError && toggle.variables?.trailId === trailId;

  return (
    <div className="absolute top-2 right-2 flex flex-col items-end gap-1">
      <button
        type="button"
        aria-pressed={saved}
        aria-label={saved ? t('card.saved', { name }) : t('card.save', { name })}
        disabled={toggle.isPending && toggle.variables?.trailId === trailId}
        onClick={() => toggle.mutate({ trailId, saved: !saved })}
        className="flex size-11 items-center justify-center rounded-full bg-white text-[#161F13] shadow-md hover:bg-[#EEF1EC] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="20"
          height="20"
          fill={saved ? 'currentColor' : 'none'}
          stroke="currentColor"
          strokeWidth="2"
          strokeLinejoin="round"
        >
          <path d="M6 3h12v18l-6-4-6 4z" />
        </svg>
      </button>
      {failed ? (
        <p role="alert" className="rounded bg-white px-2 py-1 text-xs font-medium text-critical shadow">
          {t('card.saveError')}
        </p>
      ) : null}
    </div>
  );
}
