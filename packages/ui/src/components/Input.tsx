import { type ComponentProps, useId } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';
import { describedBy, Field } from './Field';

export interface InputProps extends Omit<ComponentProps<'input'>, 'id'> {
  label: string;
  hint?: string;
  error?: string;
  id?: string;
}

export function Input({ label, hint, error, id, className, ...props }: InputProps) {
  const generated = useId();
  const inputId = id ?? generated;
  return (
    <Field id={inputId} label={label} hint={hint} error={error}>
      <input
        id={inputId}
        aria-invalid={error ? true : undefined}
        aria-describedby={describedBy(inputId, hint, error)}
        className={cn(
          `h-11 rounded-md border border-border-strong bg-surface px-3 text-base text-text placeholder:text-text-muted aria-invalid:border-critical ${focusRing}`,
          className,
        )}
        {...props}
      />
    </Field>
  );
}
