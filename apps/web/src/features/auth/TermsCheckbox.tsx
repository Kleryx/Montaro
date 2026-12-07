'use client';

import { useId } from 'react';

/** Native checkbox with rich label and an error tied to it (the UI kit's Checkbox takes plain text). */
export function TermsCheckbox({
  label,
  checked,
  onChange,
  error,
}: {
  label: React.ReactNode;
  checked: boolean;
  onChange: (checked: boolean) => void;
  error?: string;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <div className="flex flex-col gap-1">
      <div className="flex min-h-11 items-start gap-3">
        <input
          id={id}
          type="checkbox"
          checked={checked}
          onChange={(event) => onChange(event.target.checked)}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          className="mt-2.5 size-6 shrink-0 accent-[var(--color-brand)]"
        />
        <label htmlFor={id} className="py-2.5 text-base text-text">
          {label}
        </label>
      </div>
      {error ? (
        <p id={errorId} className="text-sm font-medium text-critical-text">
          {error}
        </p>
      ) : null}
    </div>
  );
}
