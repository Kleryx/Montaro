import { cn } from '../lib/cn';
import { UnknownValue } from './UnknownValue';

export interface StatTileProps {
  label: string;
  /** `null` means unknown and shows `unknownLabel`. */
  value: number | string | null;
  unit?: string;
  unknownLabel: string;
  className?: string;
}

export function StatTile({ label, value, unit, unknownLabel, className }: StatTileProps) {
  return (
    <div
      className={cn(
        'flex flex-col gap-0.5 rounded-lg bg-surface-muted px-3 py-2 text-text',
        className,
      )}
    >
      <span className="text-sm text-text-muted">{label}</span>
      {value === null ? (
        <UnknownValue label={unknownLabel} className="text-lg" />
      ) : (
        <span className="text-xl font-semibold tabular-nums">
          {value}
          {unit ? <span className="ml-1 text-sm font-normal text-text-muted">{unit}</span> : null}
        </span>
      )}
    </div>
  );
}
