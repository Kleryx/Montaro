import type { ReactNode } from 'react';

import { cn } from '../lib/cn';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  /**
   * URL of a decorative SVG illustration (e.g. `/illustrations/saved.svg`), centered and large.
   * Loaded lazily as an image so it never enters the JS bundle; its one-time animation lives in
   * the SVG and respects `prefers-reduced-motion`.
   */
  illustration?: string;
  action?: ReactNode;
  headingLevel?: 1 | 2 | 3;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  illustration,
  action,
  headingLevel = 2,
  className,
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <section
      className={cn(
        'flex flex-col gap-3 py-8 text-text',
        illustration ? 'items-center text-center' : 'items-start',
        className,
      )}
    >
      {illustration ? (
        // Decorative: plain <img> keeps the SVG (and its animation) out of the JS bundle.
        <img
          src={illustration}
          alt=""
          aria-hidden="true"
          loading="lazy"
          decoding="async"
          width={320}
          height={200}
          className="h-auto w-full max-w-sm"
        />
      ) : null}
      {icon ? (
        <span aria-hidden="true" className="text-text-muted">
          {icon}
        </span>
      ) : null}
      <Heading className="text-xl font-semibold">{title}</Heading>
      {description ? <p className="text-text-muted">{description}</p> : null}
      {action}
    </section>
  );
}
