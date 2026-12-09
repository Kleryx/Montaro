import { Tabs as RadixTabs } from 'radix-ui';
import type { ReactNode } from 'react';

import { cn } from '../lib/cn';
import { focusRing } from '../lib/focus';
import { glassClasses, type GlassTone } from '../lib/glass';

export interface TabItem {
  value: string;
  label: string;
  content: ReactNode;
  /** Shown above the label in the floating navigation bar. */
  icon?: ReactNode;
}

export interface TabsProps {
  label: string;
  items: TabItem[];
  value?: string;
  defaultValue?: string;
  onValueChange?: (value: string) => void;
  className?: string;
  /** `floating`: a 62 px opaque bar over the map; the active tab has a line on top. */
  variant?: 'line' | 'floating';
  tone?: GlassTone;
}

export function Tabs({
  label,
  items,
  className,
  defaultValue,
  variant = 'line',
  tone = 'auto',
  ...props
}: TabsProps) {
  const floating = variant === 'floating';
  return (
    <RadixTabs.Root defaultValue={defaultValue ?? items[0]?.value} className={className} {...props}>
      <RadixTabs.List
        aria-label={label}
        data-glass-variant={floating ? 'control' : undefined}
        className={
          floating
            ? `${glassClasses(tone)} flex h-[62px] items-center justify-between gap-1 rounded-control px-1.5`
            : 'flex gap-1 border-b border-border'
        }
      >
        {items.map((item) => (
          <RadixTabs.Trigger
            key={item.value}
            value={item.value}
            className={cn(
              focusRing,
              floating
                ? 'mt-press flex min-h-11 min-w-11 flex-1 flex-col items-center justify-center gap-0.5 self-stretch px-3 text-xs font-medium text-text-muted data-[state=active]:font-bold data-[state=active]:text-text data-[state=active]:shadow-[inset_0_3px_0_var(--color-brand)]'
                : 'min-h-11 border-b-2 border-transparent px-4 text-sm text-text-muted data-[state=active]:border-brand data-[state=active]:font-semibold data-[state=active]:text-text',
            )}
          >
            {item.icon ? (
              <span aria-hidden="true" className="inline-flex">
                {item.icon}
              </span>
            ) : null}
            {item.label}
          </RadixTabs.Trigger>
        ))}
      </RadixTabs.List>
      {items.map((item) => (
        <RadixTabs.Content key={item.value} value={item.value} className={`pt-4 ${focusRing}`}>
          {item.content}
        </RadixTabs.Content>
      ))}
    </RadixTabs.Root>
  );
}
