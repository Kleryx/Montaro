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
import { type ReactNode, useEffect, useId, useRef } from 'react';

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

/** The variants of `@montaro/ui`, the same as on the landing page and the rest of the site. */
const BASE_VARIANT = {
  primary: 'primary',
  secondary: 'secondary',
  ghost: 'ghost',
  danger: 'danger',
  dangerSoft: 'ghost',
} as const;

const EXTRA: Record<ButtonVariant, string> = {
  primary: '',
  secondary: '',
  // A pressed or open toggle takes the surface colour of the theme.
  ghost: 'aria-pressed:bg-surface-muted aria-expanded:bg-surface-muted',
  danger: '',
  dangerSoft: 'text-critical-text',
};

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
      variant={BASE_VARIANT[variant]}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      icon={loading ? <Spinner /> : icon}
      className={cn(SIZES[size], EXTRA[variant], className)}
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
  // The same shapes as on the trail pages: route, mountain, clock, tent, hut.
  route:
    'M6 21.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM18 7.500a2.500 2.500 0 1 0 0-5 2.500 2.500 0 0 0 0 5zM8.500 19H16a3.500 3.500 0 0 0 0-7H8a3.500 3.500 0 0 1 0-7h7.500',
  mountain: 'M2 20 9 7l4 7 2.500-4L22 20zM7.500 10 9 11.500 10.500 10',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  backpack: 'M6 20V11a6 6 0 0 1 12 0v9a1 1 0 0 1-1 1H7a1 1 0 0 1-1-1zM9.500 5.500V4a1 1 0 0 1 1-1h3a1 1 0 0 1 1 1v1.500M9.500 21v-5h5v5M10 11h4',
  tent: 'M12 4 3 20h18zM12 4v16M9 20l3-6 3 6',
  hut: 'M3 11l9-7 9 7M5 10v10h14V10M10 20v-5h4v5',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z',
  ruler: 'M3 16 16 3l5 5L8 21zM7 12l2 2M10 9l2 2M13 6l2 2',
  ascent: 'M3 18 9 12l4 4 8-8M15 8h6v6',
  plan: 'M4 4h16v12l-4 4H4zM16 20v-4h4M8 9h8M8 13h5',
  // The three levels of a tour: a hill, one peak, a range.
  hill: 'M2 19c3-7 8-10 12-7 3 2 6 4 8 7z',
  peak: 'M3 20 12 5l9 15zM9 10l3 2.500L15 10',
  compass: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.500 8.500l-2 5-5 2 2-5z',
  heart: 'M12 20s-7.500-4.800-7.500-10.400A4.400 4.400 0 0 1 12 7a4.400 4.400 0 0 1 7.500 2.600C19.500 15.200 12 20 12 20z',
  bookmark: 'M6 3h12v18l-6-4-6 4z',
  reply: 'M9 7l-5 5 5 5M4 12h10a6 6 0 0 1 6 6v1',
  search: 'M11 18a7 7 0 1 0 0-14 7 7 0 0 0 0 14zM20 20l-4-4',
  edit: 'M4 20h4L19 9l-4-4L4 16zM13 7l4 4',
  refresh: 'M20 5v5h-5M4 19v-5h5M19 10a7.500 7.500 0 0 0-13-2.500L4 10M5 14a7.500 7.500 0 0 0 13 2.500l2-2.500',
  question: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.7.300-1 .8-1 1.700M12 16.800h.01',
  warning: 'M12 4 2.500 20h19zM12 10v4M12 17h.01',
  info: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 11v5M12 8h.01',
  user: 'M19 21a7 7 0 0 0-14 0M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z',
  login: 'M14 4h5v16h-5M10 8l4 4-4 4M14 12H4',
  bell: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4',
  bellOff: 'M6 16v-5a6 6 0 0 1 12 0v5l2 2H4zM10 21h4M3 3l18 18',
  inbox: 'M4 13l3-8h10l3 8v6H4zM4 13h5l1 2h4l1-2h5',
  unlock: 'M6 11h12v9H6zM8.500 11V8a3.500 3.500 0 0 1 6.700-1.400',
  book: 'M5 5a2 2 0 0 1 2-2h12v18H7a2 2 0 0 1-2-2zM5 19a2 2 0 0 1 2-2h12M9 8h6',
  medal: 'M12 21a5.500 5.500 0 1 0 0-11 5.500 5.500 0 0 0 0 11zM8.500 11 4.500 3h5L12 8l2.500-5h5l-4 8',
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

/**
 * What a coloured tile stands for, always the same (docs/produs/comunitate-master-prompt.md):
 * trail = trails, feed, posts; tour = tours and plans; alert = conditions; people = friends and
 * likes; chat = messages.
 */
export type Tone = 'trail' | 'tour' | 'alert' | 'people' | 'chat';

const TILE_SIZES = {
  sm: ['size-9 rounded-[11px]', 'size-[18px]'],
  md: ['size-11 rounded-[14px]', 'size-[22px]'],
  lg: ['size-[52px] rounded-[16px]', 'size-[26px]'],
} as const;

/** An icon on a coloured rounded square, like the cards of the home page. Decorative. */
export function Tile({
  icon,
  tone,
  size = 'md',
  className,
}: {
  icon: IconName;
  tone: Tone;
  size?: keyof typeof TILE_SIZES;
  className?: string;
}) {
  const [box, drawing] = TILE_SIZES[size];
  return (
    <span
      aria-hidden="true"
      data-tone={tone}
      className={cn(
        'inline-flex shrink-0 items-center justify-center',
        // Messages wear the colours of the theme (#1469): the app has no blue.
        tone === 'chat' ? 'bg-brand text-on-brand' : 'community-tile',
        box,
        className,
      )}
    >
      <Icon name={icon} className={drawing} />
    </span>
  );
}

/** The title of a section, with its tile. */
export function SectionTitle({
  icon,
  tone,
  id,
  level = 2,
  children,
}: {
  icon: IconName;
  tone: Tone;
  id?: string;
  level?: 2 | 3;
  children: ReactNode;
}) {
  const Heading = `h${level}` as const;
  return (
    <div className="flex items-center gap-3">
      <Tile icon={icon} tone={tone} size="sm" />
      <Heading
        id={id}
        className={cn('min-w-0 font-bold tracking-tight', level === 2 ? 'text-xl' : 'text-lg')}
      >
        {children}
      </Heading>
    </div>
  );
}

/** A short line of detail with its icon in front. */
export function Detail({
  icon,
  children,
  className,
}: {
  icon: IconName;
  children: ReactNode;
  className?: string;
}) {
  return (
    <span className={cn('inline-flex min-w-0 items-center gap-1.5', className)}>
      <Icon name={icon} className="size-4 opacity-80" />
      <span className="min-w-0">{children}</span>
    </span>
  );
}

/** "Nothing here", inside a list or a section that already has its own title. */
export function QuietNote({ icon, children }: { icon: IconName; children: ReactNode }) {
  return (
    <p className="community-inset flex flex-col items-center gap-2 px-4 py-6 text-center text-sm text-text-muted">
      <Icon name={icon} className="size-6 opacity-70" />
      {children}
    </p>
  );
}

export interface Choice<T extends string> {
  value: T;
  label: string;
  icon: IconName;
  /** With a tone the icon sits on a coloured tile; the options are then a grid of cards. */
  tone?: Tone;
}

/** One choice out of a few, each with its icon. Plain radio buttons: arrows and screen readers work. */
export function Choices<T extends string>({
  label,
  value,
  onValueChange,
  options,
  hint,
  disabled,
}: {
  label: string;
  value: T;
  onValueChange: (value: T) => void;
  options: readonly Choice<T>[];
  hint?: string;
  disabled?: boolean;
}) {
  const name = useId();
  const cards = options.some((option) => option.tone);
  return (
    <fieldset
      className="min-w-0"
      disabled={disabled}
      aria-describedby={hint ? `${name}-hint` : undefined}
    >
      <legend className="mb-2 text-sm font-medium">{label}</legend>
      <div className={cards ? 'grid grid-cols-2 gap-2' : 'flex flex-wrap gap-2'}>
        {options.map((option) => (
          <label
            key={option.value}
            className={cn(
              'community-choice',
              cards
                ? 'gap-2.5 rounded-2xl p-2.5 max-[359px]:flex-col max-[359px]:items-start'
                : 'gap-2 rounded-full px-3.5',
            )}
          >
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              onChange={() => onValueChange(option.value)}
              className="sr-only"
            />
            {option.tone ? (
              <Tile icon={option.icon} tone={option.tone} size="sm" />
            ) : (
              <Icon name={option.icon} className="size-[18px]" />
            )}
            <span className="min-w-0">{option.label}</span>
          </label>
        ))}
      </div>
      {hint ? (
        <p id={`${name}-hint`} className="mt-2 text-sm text-text-muted">
          {hint}
        </p>
      ) : null}
    </fieldset>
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

/**
 * The title of a page with its main action. The main page of the community has the night sky and
 * the ridge of the home page (`hero`); the other pages have a coloured tile next to the title.
 */
export function PageHeader({
  title,
  intro,
  action,
  icon,
  tone,
  hero = false,
  className,
}: {
  title: string;
  intro?: string;
  action?: ReactNode;
  icon: IconName;
  tone: Tone;
  hero?: boolean;
  className?: string;
}) {
  if (hero) {
    return (
      <header
        className={cn(
          'community-hero flex flex-col items-start gap-5 px-5 pt-6 pb-16 sm:px-8 sm:pt-8 sm:pb-24',
          className,
        )}
      >
        <div className="flex flex-col gap-2">
          <h1 className="text-3xl font-bold tracking-tight sm:text-[2.75rem] sm:leading-tight">
            {title}
          </h1>
          {intro ? <p className="max-w-prose opacity-90">{intro}</p> : null}
        </div>
        {action}
      </header>
    );
  }
  return (
    <header className={cn('flex flex-wrap items-center justify-between gap-x-4 gap-y-3 px-1', className)}>
      <div className="flex min-w-0 flex-1 basis-64 items-center gap-3.5">
        <Tile icon={icon} tone={tone} size="lg" />
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight sm:text-3xl">{title}</h1>
          {intro ? <p className="max-w-prose text-sm text-text-muted sm:text-base">{intro}</p> : null}
        </div>
      </div>
      {action}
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
          <Button asChild size="lg" icon={<Icon name="login" />}>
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
        <Button
          variant="secondary"
          icon={<Icon name="refresh" className="size-[18px]" />}
          onClick={onRetry}
        >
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
  icon = 'trash',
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
  /** The icon of the button that does it. */
  icon?: IconName;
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
        <Button
          variant="secondary"
          icon={<Icon name="back" className="size-[18px]" />}
          onClick={() => onOpenChange(false)}
        >
          {cancel}
        </Button>
        <Button
          variant="danger"
          icon={<Icon name={icon} className="size-[18px]" />}
          loading={pending}
          onClick={onConfirm}
        >
          {confirm}
        </Button>
      </div>
    </Dialog>
  );
}
