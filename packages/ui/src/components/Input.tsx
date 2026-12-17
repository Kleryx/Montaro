import { type ComponentProps, type ReactNode, useId } from 'react';

import { cn } from '../lib/cn';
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
  /** For the `search` variant: a control at the end of the field, e.g. a clear button. */
  endAdornment?: ReactNode;
  /** A smaller control (36 px), for toolbars and filter bars. */
  compact?: boolean;
}

export function Input({
  label,
  hint,
  error,
  id,
  className,
  variant = 'default',
  tone = 'onLight',
  endAdornment,
  compact = false,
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
            'flex h-[52px] items-center gap-2.5 rounded-control px-[18px] ring-brand focus-within:ring-[1.5px]',
            className,
          )}
        >
          <SearchIcon />
          <input
            type="search"
            {...control}
            className="h-full min-w-0 flex-1 bg-transparent text-base text-inherit outline-none focus-visible:outline-none placeholder:text-current placeholder:opacity-80 [&::-webkit-search-cancel-button]:appearance-none [&::-webkit-search-cancel-button]:hidden"
            {...props}
          />
          {endAdornment}
        </div>
      </Field>
    );
  }
  return (
    <Field id={inputId} label={label} hint={hint} error={error}>
      <input
        {...control}
        className={cn(
          `mt-ease h-11 rounded-control border-[1.5px] border-border bg-surface px-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-border-strong focus:border-brand focus:outline-none focus-visible:outline-none text-base text-text placeholder:text-text-muted aria-invalid:border-critical`,
          compact && 'h-9 px-3 text-sm',
          className,
        )}
        {...props}
      />
    </Field>
  );
}
