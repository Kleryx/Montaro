import { Select as RadixSelect } from 'radix-ui';
import { useId } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';
import { describedBy, Field } from './Field';

export interface SelectOption {
  value: string;
  label: string;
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
  className?: string;
}

export function Select({
  label,
  options,
  placeholder,
  hint,
  error,
  className,
  ...props
}: SelectProps) {
  const id = useId();
  return (
    <Field id={id} label={label} hint={hint} error={error} className={className}>
      <RadixSelect.Root {...props}>
        <RadixSelect.Trigger
          id={id}
          aria-describedby={describedBy(id, hint, error)}
          aria-invalid={error ? true : undefined}
          className={cn(
            `mt-ease inline-flex h-11 items-center justify-between gap-2 rounded-control border-[1.5px] border-border bg-surface px-3.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)] hover:border-border-strong focus-visible:border-brand text-base text-text ${focusRing}`,
          )}
        >
          <RadixSelect.Value placeholder={placeholder} />
          <RadixSelect.Icon aria-hidden="true">▾</RadixSelect.Icon>
        </RadixSelect.Trigger>
        <RadixSelect.Portal>
          <RadixSelect.Content
            position="popper"
            sideOffset={4}
            className="z-50 min-w-[var(--radix-select-trigger-width)] mt-pop rounded-lg border border-border bg-surface p-1 text-text shadow-raised"
          >
            <RadixSelect.Viewport>
              {options.map((option) => (
                <RadixSelect.Item
                  key={option.value}
                  value={option.value}
                  className="flex min-h-11 cursor-pointer items-center rounded-md px-3 outline-none data-[highlighted]:bg-surface-muted"
                >
                  <RadixSelect.ItemText>{option.label}</RadixSelect.ItemText>
                </RadixSelect.Item>
              ))}
            </RadixSelect.Viewport>
          </RadixSelect.Content>
        </RadixSelect.Portal>
      </RadixSelect.Root>
    </Field>
  );
}
