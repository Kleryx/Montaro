'use client';

import { Badge } from '@montaro/ui';
import { useQuery } from '@tanstack/react-query';
import { useTranslations } from 'next-intl';
import type { ReactNode } from 'react';
import { z } from 'zod';

import { ApiError, apiFetch } from '@/lib/api';

/** The "Supporter" badge. Meant for the account page; shown only to supporters. */
export function SupporterBadge() {
  const t = useTranslations('billing');
  return <Badge tone="accent">{t('badge')}</Badge>;
}

/** Label and colour of a plan's badge, as the API sends them (from `plans.py`). */
export const planBadgeSchema = z.object({ plan: z.string(), label: z.string(), color: z.string() });
export type PlanBadgeData = z.infer<typeof planBadgeSchema>;

const ownBadgeSchema = z.object({ badge: planBadgeSchema.nullable().optional() });
export const ownPlanBadgeKey = ['billing', 'own-plan-badge'] as const;

/** The badge of the signed-in user's own plan; `null` for the free plan or when signed out. */
export function useOwnPlanBadge(enabled: boolean): PlanBadgeData | null {
  const query = useQuery({
    queryKey: ownPlanBadgeKey,
    enabled,
    queryFn: ({ signal }) =>
      apiFetch('/api/v1/me/entitlements', { schema: ownBadgeSchema, signal }),
    retry: (count, error) => !(error instanceof ApiError && error.status === 401) && count < 2,
  });
  return query.data?.badge ?? null;
}

const HEX = /^#[0-9a-fA-F]{6}$/;

function safeColor(color: string): string {
  return HEX.test(color) ? color : '#94F477';
}

function readableOn(color: string): string {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16));
  return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? '#161F13' : '#FFFFFF';
}

function gradient(color: string): string {
  return `linear-gradient(135deg, ${color}, color-mix(in srgb, ${color} 70%, white))`;
}

/** The small pill with the plan's name. The name is text, so the colour is never the only signal. */
export function PlanBadge({ badge }: { badge: PlanBadgeData }) {
  const color = safeColor(badge.color);
  return (
    <span
      data-plan={badge.plan}
      className="inline-flex items-center rounded-full px-2 py-0.5 text-xs font-semibold"
      style={{ backgroundImage: gradient(color), color: readableOn(color) }}
    >
      {badge.label}
    </span>
  );
}

/**
 * A ring in the plan's colour around an avatar. The ring is decorative; for screen readers the
 * plan is said in text (`srLabel`), so it is not conveyed by colour alone.
 */
export function PlanRing({
  badge,
  srLabel,
  children,
}: {
  badge: PlanBadgeData | null;
  srLabel: string;
  children: ReactNode;
}) {
  if (!badge) return <>{children}</>;
  return (
    <span
      data-plan-ring={badge.plan}
      className="inline-flex rounded-full p-0.5"
      style={{ backgroundImage: gradient(safeColor(badge.color)) }}
    >
      {children}
      <span className="sr-only">{srLabel}</span>
    </span>
  );
}
