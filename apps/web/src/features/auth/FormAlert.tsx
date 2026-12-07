import { Callout } from '@montaro/ui';
import type { ReactNode } from 'react';

/** Error summary shown above a form; announced to screen readers (role="alert"). */
export function FormAlert({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <Callout variant="critical" title={title}>
      {children}
    </Callout>
  );
}
