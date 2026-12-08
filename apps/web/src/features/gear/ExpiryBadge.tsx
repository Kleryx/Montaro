import { Badge } from '@montaro/ui';
import { useTranslations } from 'next-intl';

/** Same window as the daily e-mail: from 30 days before the expiry date. */
export const EXPIRY_WINDOW_DAYS = 30;

const DAY_MS = 86_400_000;

function dayNumber(year: number, month: number, day: number): number {
  return Date.UTC(year, month - 1, day) / DAY_MS;
}

/** Whole days from `today` to the `YYYY-MM-DD` expiry date; negative once it has passed. */
export function daysUntil(expiresOn: string, today: Date = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(expiresOn);
  if (!match) return null;
  const [, year, month, day] = match;
  return (
    dayNumber(Number(year), Number(month), Number(day)) -
    dayNumber(today.getFullYear(), today.getMonth() + 1, today.getDate())
  );
}

function ClockIcon() {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon="clock"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="M12 7v5l3 2" />
    </svg>
  );
}

function ExpiredIcon() {
  return (
    <svg
      width={14}
      height={14}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon="expired"
    >
      <circle cx="12" cy="12" r="9" />
      <path d="m9 9 6 6M15 9l-6 6" />
    </svg>
  );
}

/** "Expires in n days" within the window, "Expired" after the date; nothing otherwise. */
export function ExpiryBadge({ expiresOn, today }: { expiresOn?: string | null; today?: Date }) {
  const t = useTranslations('gear');
  if (!expiresOn) return null;
  const days = daysUntil(expiresOn, today);
  if (days === null || days > EXPIRY_WINDOW_DAYS) return null;
  const expired = days < 0;
  return (
    <Badge tone={expired ? 'critical' : 'warning'} className="gap-1 self-start">
      {expired ? <ExpiredIcon /> : <ClockIcon />}
      <span>{expired ? t('inventory.expiry.expired') : t('inventory.expiry.soon', { days })}</span>
    </Badge>
  );
}
