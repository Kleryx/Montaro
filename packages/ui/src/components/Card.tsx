import type { ReactNode } from 'react';

import { cn } from '../lib/cn';

export interface CardProps {
  title?: string;
  /** Heading level for the title (2–4). */
  headingLevel?: 2 | 3 | 4;
  children: ReactNode;
  className?: string;
}

export function Card({ title, headingLevel = 3, children, className }: CardProps) {
  const Heading = `h${headingLevel}` as const;
  return (
    <section className={cn('rounded-card border border-border bg-surface p-4 text-text shadow-card', className)}>
      {title ? <Heading className="mb-2 text-lg font-semibold">{title}</Heading> : null}
      {children}
    </section>
  );
}
