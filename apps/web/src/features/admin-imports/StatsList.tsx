import { UnknownValue } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function Value({ value }: { value: unknown }) {
  const t = useTranslations('admin-imports');
  const format = useFormatter();
  if (value === null || value === undefined) return <UnknownValue label={t('detail.unknown')} />;
  if (typeof value === 'number') return <>{format.number(value)}</>;
  if (typeof value === 'string' || typeof value === 'boolean') return <>{String(value)}</>;
  if (isRecord(value)) {
    const entries = Object.entries(value);
    return (
      <ul className="space-y-0.5">
        {entries.map(([key, inner]) => (
          <li key={key}>
            <span className="text-text-muted">{key}: </span>
            <Value value={inner} />
          </li>
        ))}
      </ul>
    );
  }
  return <>{JSON.stringify(value)}</>;
}

/** The statistics of a run; known keys get a translated label, others show their raw name. */
export function StatsList({
  stats,
  compact = false,
}: {
  stats: Record<string, unknown>;
  compact?: boolean;
}) {
  const t = useTranslations('admin-imports');
  const entries = Object.entries(stats);
  if (entries.length === 0) return null;
  return (
    <dl
      className={
        compact ? 'flex flex-wrap gap-x-4 gap-y-1 text-sm' : 'grid gap-x-6 gap-y-2 sm:grid-cols-2'
      }
    >
      {entries.map(([key, value]) => (
        <div key={key} className={compact ? 'flex gap-1' : ''}>
          <dt className={compact ? 'text-text-muted' : 'text-sm text-text-muted'}>
            {t.has(`stats.${key}`) ? t(`stats.${key}`) : key}
            {compact ? ':' : ''}
          </dt>
          <dd className={compact ? '' : 'font-semibold'}>
            <Value value={value} />
          </dd>
        </div>
      ))}
    </dl>
  );
}
