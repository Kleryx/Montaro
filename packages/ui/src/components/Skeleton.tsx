import { cn } from '../lib/cn';

export interface SkeletonProps {
  className?: string;
  /** Read by screen readers while content loads, e.g. "Se încarcă…". */
  label?: string;
}

export function Skeleton({ className, label }: SkeletonProps) {
  return (
    <div
      role={label ? 'status' : undefined}
      className={cn(
        'animate-pulse rounded-md bg-surface-muted motion-reduce:animate-none',
        className,
      )}
    >
      {label ? <span className="sr-only">{label}</span> : null}
    </div>
  );
}
