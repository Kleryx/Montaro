import { cn } from '@montaro/ui';
import type { ComponentProps, ReactNode } from 'react';

/**
 * Shared look of the administration pages, built on the tokens and components of `@montaro/ui`:
 * page header, panels for list items and groups, text areas, tables and map frames.
 */

/** A card for one item of a list (a user, an alert, an import run, ...). */
export const ADMIN_PANEL = 'rounded-card border border-border bg-surface p-4 shadow-card';

/** A group of related fields in a form. */
export const ADMIN_GROUP =
  'space-y-3 rounded-card border border-border bg-surface p-4 shadow-card [&>legend]:px-1 [&>legend]:font-semibold';

/** A frame around a map or another embedded widget. */
export const ADMIN_FRAME = 'overflow-hidden rounded-card border border-border shadow-card';

/** Same look as the `Input` of `@montaro/ui`, for multi-line fields. */
export const ADMIN_TEXTAREA =
  'mt-ease w-full rounded-control border-[1.5px] border-border bg-surface p-3.5 text-base text-text shadow-[0_1px_2px_rgba(0,0,0,0.04)] placeholder:text-text-muted hover:border-border-strong focus:border-brand focus:outline-none focus-visible:outline-none aria-invalid:border-critical';

/** Same look as the `Input` of `@montaro/ui`, for fields that are not wrapped by it. */
export const ADMIN_FIELD =
  'mt-ease min-h-11 w-full rounded-control border-[1.5px] border-border bg-surface px-3.5 text-base text-text shadow-[0_1px_2px_rgba(0,0,0,0.04)] placeholder:text-text-muted hover:border-border-strong focus:border-brand focus:outline-none focus-visible:outline-none aria-invalid:border-critical';

/** Title, optional description and actions at the top of an administration page. */
export function AdminPageHeader({
  title,
  description,
  actions,
  id,
}: {
  title: ReactNode;
  description?: ReactNode;
  actions?: ReactNode;
  id?: string;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-3 border-b border-border pb-4">
      <div className="min-w-0">
        <h1 id={id} className="text-2xl font-bold break-words text-text md:text-3xl">
          {title}
        </h1>
        {description ? <p className="mt-1 max-w-3xl text-text-muted">{description}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
    </header>
  );
}

/** A heading of a block inside a page (level 2). */
export const ADMIN_H2 = 'text-xl font-semibold text-text';

/**
 * A table in a card with a fixed header: the card scrolls (also sideways on a phone) and the
 * header row stays on top.
 */
export function AdminTable({ className, children, ...props }: ComponentProps<'table'>) {
  return (
    <div className="max-h-[70vh] overflow-auto rounded-card border border-border bg-surface shadow-card">
      <table className={cn('w-full border-collapse text-left text-sm', className)} {...props}>
        {children}
      </table>
    </div>
  );
}

export const ADMIN_TH =
  'sticky top-0 z-10 border-b border-border bg-surface-muted px-4 py-3 text-xs font-semibold tracking-wide text-text-muted uppercase';
export const ADMIN_TD = 'px-4 py-3 align-top';
export const ADMIN_TR = 'border-t border-border first:border-t-0 hover:bg-surface-muted/60';
