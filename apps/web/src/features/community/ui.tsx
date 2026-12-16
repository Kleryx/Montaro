'use client';

import {
  Button as BaseButton,
  type ButtonProps as BaseButtonProps,
  Callout,
  cn,
  Dialog,
  EmptyState as BaseEmptyState,
  type EmptyStateProps,
  Tabs as BaseTabs,
  type TabsProps,
} from '@montaro/ui';
import { type ReactNode, useEffect, useRef } from 'react';

import { Link } from '@/i18n/navigation';

/*
 * The look of the community (#1408), in one place: buttons, cards, tabs, empty states and
 * confirmations. The behaviour and the accessibility come from `@montaro/ui`; only the looks are
 * set here, with the `community-*` classes of `globals.css`.
 */

export const cardClass = 'community-card';
/** A multi-line field that looks like the one-line `Input`. */
export const fieldClass =
  'community-field mt-ease w-full p-3.5 text-base text-text placeholder:text-text-muted focus-visible:outline-none disabled:opacity-60';
/** The column of every community page. */
export const pageClass = 'mx-auto flex w-full flex-col gap-5 px-3 py-5 sm:px-4 sm:py-8';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'dangerSoft';

const SIZES = {
  // 36 px with a mouse, 44 px with a finger.
  sm: 'h-9 min-h-9 px-3.5 text-sm pointer-coarse:h-11 pointer-coarse:min-h-11',
  md: 'h-11 px-5 text-[0.9375rem]',
  lg: 'h-12 px-6 text-base',
} as const;

export interface ButtonProps extends Omit<BaseButtonProps, 'variant' | 'size' | 'tone'> {
  variant?: ButtonVariant;
  size?: keyof typeof SIZES;
  /** The action is being sent: a spinner takes the place of the icon and the button is off. */
  loading?: boolean;
}

export function Spinner({ className = 'size-[18px]' }: { className?: string }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={cn('shrink-0 motion-safe:animate-spin', className)}
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
    >
      <path d="M12 3a9 9 0 1 0 9 9" />
    </svg>
  );
}

export function Button({
  variant = 'primary',
  size = 'md',
  loading = false,
  disabled,
  icon,
  className,
  ...props
}: ButtonProps) {
  return (
    <BaseButton
      variant="ghost"
      data-look={variant}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      icon={loading ? <Spinner /> : icon}
      className={cn('community-btn', SIZES[size], className)}
      {...props}
    />
  );
}

/** A round button with only an icon; its name is read by screen readers and shown on hover. */
export function RoundButton({
  label,
  icon,
  className,
  ...props
}: Omit<ButtonProps, 'children' | 'asChild'> & { label: string }) {
  return (
    <Button
      variant="ghost"
      aria-label={label}
      title={label}
      icon={icon}
      className={cn('size-11 px-0', className)}
      {...props}
    />
  );
}

/** One-line icons of the community, all drawn with the same stroke. */
const ICONS = {
  plus: 'M12 5v14M5 12h14',
  back: 'M15 5l-7 7 7 7',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'm5 12.5 4.5 4.5L19 7.5',
  chat: 'M4 5h16v11H9l-5 4z',
  send: 'M22 2 11 13M22 2l-7 20-4-9-9-4z',
  trash: 'M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13M10 11v5M14 11v5',
  flag: 'M5 21V4M5 4h11l-2 4 2 4H5',
  link: 'M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3A4 4 0 0 0 11 18.700l1-1',
  share: 'M4 12v7a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-7M16 6l-4-4-4 4M12 2v13',
  addPerson: 'M15 20a6 6 0 0 0-12 0M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM19 8v6M16 11h6',
  people: 'M16 20a6 6 0 0 0-12 0M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM20 20a5 5 0 0 0-3.500-4.800M15.500 3.500a4 4 0 0 1 0 7',
  calendar: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10h16M8 3v4M16 3v4',
  pin: 'M12 21s-7-5.500-7-11a7 7 0 0 1 14 0c0 5.500-7 11-7 11zM12 12.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5z',
  lock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 7 0v3',
  globe: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18',
  up: 'M6 15l6-6 6 6',
  down: 'M6 9l6 6 6-6',
  image: 'M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4M15.500 9.500h.01',
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.500a3.500 3.500 0 1 0 0-7 3.500 3.500 0 0 0 0 7z',
  exit: 'M10 4H5v16h5M14 8l4 4-4 4M18 12H9',
  block: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM5.600 5.600l12.800 12.800',
} as const;

export type IconName = keyof typeof ICONS;

export function Icon({
  name,
  filled = false,
  className = 'size-5',
}: {
  name: IconName;
  filled?: boolean;
  className?: string;
}) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={cn('shrink-0', className)}
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={ICONS[name]} />
    </svg>
  );
}

/** Tabs as a pill switcher. On a narrow screen the row scrolls by itself, never the page. */
export function Tabs({ className, onValueChange, ...props }: Omit<TabsProps, 'variant' | 'tone'>) {
  const root = useRef<HTMLDivElement>(null);

  // Keeps the open tab in view in its own row, without moving the page.
  function reveal() {
    const list = root.current?.querySelector<HTMLElement>('[role="tablist"]');
    const tab = list?.querySelector<HTMLElement>('[data-state="active"]');
    if (list && tab) list.scrollLeft = tab.offsetLeft - (list.clientWidth - tab.offsetWidth) / 2;
  }
  useEffect(reveal, []);

  return (
    <div ref={root} className="min-w-0">
      <BaseTabs
        {...props}
        className={cn('community-tabs', className)}
        onValueChange={(value) => {
          onValueChange?.(value);
          requestAnimationFrame(reveal);
        }}
      />
    </div>
  );
}

export function EmptyState({ className, ...props }: EmptyStateProps) {
  return (
    <BaseEmptyState
      {...props}
      className={cn(
        cardClass,
        'community-rise items-center px-6 py-10 text-center [&_img]:max-w-52 [&>p]:max-w-md',
        className,
      )}
    />
  );
}

/** The title of a page with its main action. */
export function PageHeader({
  title,
  intro,
  action,
  className,
}: {
  title: string;
  intro?: string;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <header className={cn('flex flex-col gap-2 px-1', className)}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold tracking-tight sm:text-4xl">{title}</h1>
        {action}
      </div>
      {intro ? <p className="max-w-prose text-text-muted">{intro}</p> : null}
    </header>
  );
}

/** What a signed-out visitor sees on every community page. */
export function LoginCard({ title, action, next }: { title: string; action: string; next: string }) {
  return (
    <div className={cn(pageClass, 'max-w-xl')}>
      <EmptyState
        illustration="/illustrations/groups.svg"
        title={title}
        headingLevel={1}
        action={
          <Button asChild size="lg">
            <Link href={`/login?next=${encodeURIComponent(next)}`}>{action}</Link>
          </Button>
        }
      />
    </div>
  );
}

/** A list or page that could not be loaded: what happened, and a way to try again. */
export function LoadError({
  title,
  text,
  retry,
  onRetry,
  className,
}: {
  title: string;
  text?: string;
  retry?: string;
  onRetry?: () => void;
  className?: string;
}) {
  return (
    <div className={cn('flex flex-col items-start gap-3', className)}>
      <Callout variant="critical" title={title} className="w-full rounded-2xl">
        {text}
      </Callout>
      {onRetry ? (
        <Button variant="secondary" onClick={onRetry}>
          {retry}
        </Button>
      ) : null}
    </div>
  );
}

/** Asks before something that cannot be undone or that others feel. A failure stays in the window. */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  text,
  confirm,
  cancel,
  pending = false,
  error,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  text?: string;
  confirm: string;
  cancel: string;
  pending?: boolean;
  error?: string | null;
  onConfirm: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={text}
      closeLabel={cancel}
    >
      {error ? (
        <p role="alert" className="mb-4 text-sm font-semibold text-critical-text">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="secondary" onClick={() => onOpenChange(false)}>
          {cancel}
        </Button>
        <Button variant="danger" loading={pending} onClick={onConfirm}>
          {confirm}
        </Button>
      </div>
    </Dialog>
  );
}
