import type { ReactNode } from 'react';

import { cn } from '../lib/cn';

export interface EmptyStateProps {
  title: string;
  description?: string;
  icon?: ReactNode;
  action?: ReactNode;
  headingLevel?: 1 | 2 | 3;
  className?: string;
}

export function EmptyState({
  title,
  description,
  icon,
  action,
  headingLevel = 2,
  className,
}: EmptyStateProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <section className={cn('flex flex-col items-start gap-3 py-8 text-text', className)}>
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
