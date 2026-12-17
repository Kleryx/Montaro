import { Select as RadixSelect } from 'radix-ui';
import { type ReactNode, useId } from 'react';

import { cn } from '../lib/cn';
import { describedBy, Field } from './Field';

export interface SelectOption {
  value: string;
  label: string;
  /** Optional small picture before the label (e.g. a logo), in the list and on the trigger. */
  icon?: ReactNode;
}

export interface SelectProps {
  label: string;
  options: SelectOption[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  placeholder?: string;
  hint?: string;
  error?: string;
  disabled?: boolean;
  required?: boolean;
  name?: string;
  id?: string;
  /** Keep the label for screen readers only. */
  hideLabel?: boolean;
  /** A smaller control (36 px), for toolbars and filter bars. */
  compact?: boolean;
  className?: string;
}

// Radix reserves the empty string for "no value", but many lists use `''` for an option such as
// "All". That option gets this internal value, and `onValueChange` receives `''` again.
const EMPTY = '__montaro_select_empty__';

function Chevron({ d, size = 16 }: { d: string; size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.25"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={d} />
    </svg>
  );
}

const DOWN = 'm6 9 6 6 6-6';
const UP = 'm18 15-6-6-6 6';

export function Select({
  label,
  options,
  value,
  defaultValue,
  onValueChange,
  placeholder,
  hint,
  error,
  id,
  hideLabel,
  compact = false,
  className,
  ...props
}: SelectProps) {
  const generated = useId();
  const selectId = id ?? generated;
  const hasEmpty = options.some((option) => option.value === '');
  const toRadix = (current: string | undefined) => (hasEmpty && current === '' ? EMPTY : current);
  return (
    // A click on the label would click the trigger and open the list (#1174): only the trigger opens it.
    <div
      className="contents"
      onClick={(event) => {
        if (event.target instanceof Element && event.target.closest('label')) {
          event.preventDefault();
        }
      }}
    >
    <Field
      id={selectId}
      label={label}
      hint={hint}
      error={error}
      className={className}
      hideLabel={hideLabel}
    >
      <RadixSelect.Root
        {...props}
        value={toRadix(value)}
        defaultValue={toRadix(defaultValue)}
        onValueChange={
          onValueChange ? (next) => onValueChange(next === EMPTY ? '' : next) : undefined
        }
      >
        <RadixSelect.Trigger
          id={selectId}
          aria-describedby={describedBy(selectId, hint, error)}
          aria-invalid={error ? true : undefined}
          className={cn(
            `mt-ease inline-flex h-11 items-center justify-between gap-2 rounded-control border-[1.5px] border-border bg-surface px-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-border-strong focus:border-brand focus:outline-none data-[state=open]:border-brand text-base text-text data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50`,
            compact && 'h-9 px-3 text-sm',
          )}
        >
          <span className="min-w-0 truncate text-left">
            <RadixSelect.Value placeholder={placeholder} />
          </span>
          <RadixSelect.Icon aria-hidden="true" className="shrink-0 text-text-muted">
            <Chevron d={DOWN} />
          </RadixSelect.Icon>
        </RadixSelect.Trigger>
        <RadixSelect.Portal>
          <RadixSelect.Content
            position="popper"
            sideOffset={6}
            className="mt-pop z-50 max-h-[var(--radix-select-content-available-height)] min-w-[var(--radix-select-trigger-width)] overflow-hidden rounded-xl border border-border/60 bg-surface text-text shadow-[0_16px_40px_-12px_rgba(22,31,19,0.28),0_2px_6px_rgba(22,31,19,0.06)]"
          >
            <RadixSelect.ScrollUpButton className="flex h-7 cursor-default items-center justify-center text-text-muted">
              <Chevron d={UP} size={14} />
            </RadixSelect.ScrollUpButton>
            <RadixSelect.Viewport className="p-1.5">
              {options.map((option) => (
                <RadixSelect.Item
                  key={option.value}
                  value={option.value === '' ? EMPTY : option.value}
                  className="mt-ease relative flex min-h-11 cursor-pointer items-center rounded-lg pr-8 pl-2.5 text-base outline-none select-none data-[highlighted]:bg-surface-muted data-[disabled]:opacity-50"
                >
                  <RadixSelect.ItemText>
                    {option.icon ? (
                      <span className="inline-flex min-w-0 items-center gap-2 align-middle">
                        {option.icon}
                        <span className="truncate">{option.label}</span>
                      </span>
                    ) : (
                      option.label
                    )}
                  </RadixSelect.ItemText>
                  <RadixSelect.ItemIndicator className="absolute right-2.5 flex" aria-hidden="true">
                    <svg
                      width="14"
                      height="14"
                      viewBox="0 0 24 24"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.75"
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    >
                      <path d="m5 12.5 4.5 4.5L19 7.5" />
                    </svg>
                  </RadixSelect.ItemIndicator>
                </RadixSelect.Item>
              ))}
            </RadixSelect.Viewport>
            <RadixSelect.ScrollDownButton className="flex h-7 cursor-default items-center justify-center text-text-muted">
              <Chevron d={DOWN} size={14} />
            </RadixSelect.ScrollDownButton>
          </RadixSelect.Content>
        </RadixSelect.Portal>
      </RadixSelect.Root>
    </Field>
    </div>
  );
}
