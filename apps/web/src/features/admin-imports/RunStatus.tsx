import { Badge } from '@montaro/ui';
import { useTranslations } from 'next-intl';

import type { Status } from './schemas';

const TONES = {
  running: 'neutral',
  succeeded: 'brand',
  failed: 'critical',
  aborted: 'warning',
} as const;

// Each status has its own shape, so it is not told by colour alone (the text is always shown).
const ICONS: Record<Status, string> = {
  running: 'M12 6v6l4 2M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18Z',
  succeeded: 'm5 12 5 5L20 7',
  failed: 'M6 6l12 12M18 6 6 18',
  aborted: 'M5 12h14',
};

export function RunStatus({ status }: { status: Status }) {
  const t = useTranslations('admin-imports');
  return (
    <Badge tone={TONES[status]}>
      <span className="inline-flex items-center gap-1">
        <svg
          aria-hidden="true"
          viewBox="0 0 24 24"
          width="14"
          height="14"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          data-status-icon={status}
        >
          <path d={ICONS[status]} />
        </svg>
        {t(`status.${status}`)}
      </span>
    </Badge>
  );
}
