import { cn } from '../lib/cn';

/** A missing value: shown as text (e.g. "necunoscut"), never as 0 or an estimate. */
export function UnknownValue({ label, className }: { label: string; className?: string }) {
  return (
    <span data-unknown="true" className={cn('text-text-muted italic', className)}>
      {label}
    </span>
  );
}
