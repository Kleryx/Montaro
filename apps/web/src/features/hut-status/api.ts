import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/** `GET|PUT /api/v1/pois/{id}/hut-status`: the keeper's declaration; `unknown` once stale. */
export const hutStatusSchema = z.object({
  status: z.enum(['open', 'closed', 'unknown']),
  water: z.enum(['available', 'unavailable', 'unknown']),
  note: z.string().nullable(),
  note_ro: z.string().nullable().optional(),
  note_en: z.string().nullable().optional(),
  updated_at: z.string().nullable(),
  stale: z.boolean(),
});

export type HutStatus = z.infer<typeof hutStatusSchema>;
export type HutState = HutStatus['status'];
export type HutWater = HutStatus['water'];

export interface HutStatusInput {
  status: HutState;
  water: HutWater;
  note_ro: string | null;
  note_en: string | null;
}

export const HUT_CATEGORIES = ['alpine_hut', 'wilderness_hut'] as const;

export function isHutCategory(category: string): boolean {
  return (HUT_CATEGORIES as readonly string[]).includes(category);
}

export function hutStatusKey(placeId: string) {
  return ['hut-status', placeId] as const;
}

const path = (placeId: string) => `/api/v1/pois/${encodeURIComponent(placeId)}/hut-status`;

export function fetchHutStatus(placeId: string, signal?: AbortSignal): Promise<HutStatus> {
  return apiFetch(path(placeId), { schema: hutStatusSchema, signal });
}

export function saveHutStatus(placeId: string, input: HutStatusInput): Promise<HutStatus> {
  return apiFetch(path(placeId), { method: 'PUT', body: input, schema: hutStatusSchema });
}

/** Whole days since `updatedAt` (never negative). */
export function daysSince(updatedAt: string, now: number = Date.now()): number {
  return Math.max(0, Math.floor((now - Date.parse(updatedAt)) / 86_400_000));
}

/** `GET|PUT /api/v1/pois/{id}/hut-program`: the schedule, from public sources or the keeper (#793). */
export const hutProgramSchema = z.object({
  state: z.enum(['all_year', 'seasonal', 'closed', 'unknown']),
  months: z.array(z.number()).nullable(),
  phones: z.array(z.string()),
  website: z.string().nullable(),
  note_ro: z.string().nullable(),
  note_en: z.string().nullable(),
  prices_ro: z.string().nullable().optional(),
  prices_en: z.string().nullable().optional(),
  sources: z.array(z.string()),
  source_date: z.string().nullable(),
  origin: z.enum(['public_source', 'keeper']),
  checked_at: z.string(),
  open_now: z.boolean().nullable(),
});

export type HutProgram = z.infer<typeof hutProgramSchema>;
export type HutProgramState = HutProgram['state'];

export interface HutProgramInput {
  state: HutProgramState;
  months: number[] | null;
  phones: string[];
  website: string | null;
  note_ro: string | null;
  note_en: string | null;
  prices_ro: string | null;
  prices_en: string | null;
}

export function hutProgramKey(placeId: string) {
  return ['hut-program', placeId] as const;
}

const programPath = (placeId: string) => `/api/v1/pois/${encodeURIComponent(placeId)}/hut-program`;

export function fetchHutProgram(placeId: string, signal?: AbortSignal): Promise<HutProgram | null> {
  return apiFetch(programPath(placeId), { schema: hutProgramSchema.nullable(), signal });
}

export function saveHutProgram(placeId: string, input: HutProgramInput): Promise<HutProgram> {
  return apiFetch(programPath(placeId), { method: 'PUT', body: input, schema: hutProgramSchema });
}
