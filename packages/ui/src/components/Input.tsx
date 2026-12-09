import { type ComponentProps, useId } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';
import { glassClasses, type GlassTone } from '../lib/glass';
import { describedBy, Field } from './Field';
import { SearchIcon } from './icons';

export interface InputProps extends Omit<ComponentProps<'input'>, 'id'> {
  label: string;
  hint?: string;
  error?: string;
  id?: string;
  /** `search`: a 52 px opaque field with a search icon over the map; the label is for screen readers. */
  variant?: 'default' | 'search';
  /** For the `search` variant: what the field sits on. */
  tone?: GlassTone;
}

export function Input({
  label,
  hint,
  error,
  id,
  className,
  variant = 'default',
  tone = 'onLight',
  ...props
}: InputProps) {
  const generated = useId();
  const inputId = id ?? generated;
  const control = {
    id: inputId,
    'aria-invalid': error ? true : undefined,
    'aria-describedby': describedBy(inputId, hint, error),
  } as const;
  if (variant === 'search') {
    return (
      <Field id={inputId} label={label} hint={hint} error={error} hideLabel>
        <div
          className={cn(
            glassClasses(tone),
            'flex h-[52px] items-center gap-2.5 rounded-control px-[18px] focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus',
            className,
          )}
        >
          <SearchIcon />
          <input
            type="search"
            {...control}
            className="h-full min-w-0 flex-1 bg-transparent text-base text-inherit outline-none placeholder:text-current placeholder:opacity-80"
            {...props}
          />
        </div>
      </Field>
    );
  }
  return (
    <Field id={inputId} label={label} hint={hint} error={error}>
      <input
        {...control}
        className={cn(
          `mt-ease h-11 rounded-control border-[1.5px] border-border bg-surface px-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-border-strong focus-visible:border-brand text-base text-text placeholder:text-text-muted aria-invalid:border-critical ${focusRing}`,
          className,
        )}
        {...props}
      />
    </Field>
  );
}
