import { z } from 'zod';

import { ApiError, apiFetch } from '@/lib/api';

export const LANGUAGES = ['ro', 'en', 'hu', 'de', 'fr', 'it', 'es', 'uk', 'ru', 'sr'] as const;
export const ATTESTATION_TYPES = ['application/pdf', 'image/jpeg', 'image/png'] as const;
export type AttestationType = (typeof ATTESTATION_TYPES)[number];
export const MAX_ATTESTATION_BYTES = 5 * 1024 * 1024;

const areaSchema = z.object({ id: z.string(), name: z.string() });

export const verifiedGuideSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  bio: z.string().nullable(),
  languages: z.array(z.string()),
  areas: z.array(areaSchema),
  years_experience: z.number(),
  certification_label: z.string(),
  contact_url: z.string().nullable(),
  verified_at: z.string(),
});
export type VerifiedGuide = z.infer<typeof verifiedGuideSchema>;

const verifiedPageSchema = z.object({
  items: z.array(verifiedGuideSchema),
  next_cursor: z.string().nullable(),
});

export const STATUSES = ['uploading', 'pending', 'approved', 'rejected', 'revoked'] as const;
export type Status = (typeof STATUSES)[number];

export const ownApplicationSchema = z.object({
  id: z.string(),
  display_name: z.string(),
  bio: z.string().nullable(),
  languages: z.array(z.string()),
  areas: z.array(areaSchema),
  years_experience: z.number(),
  certification_label: z.string(),
  contact_url: z.string().nullable(),
  contact_public: z.boolean(),
  published: z.boolean(),
  status: z.enum(STATUSES),
  verified_at: z.string().nullable(),
  decided_at: z.string().nullable(),
  note: z.string().nullable(),
  created_at: z.string(),
});
export type OwnApplication = z.infer<typeof ownApplicationSchema>;

const ownListSchema = z.object({ items: z.array(ownApplicationSchema) });
const createdSchema = z.object({
  application: ownApplicationSchema,
  upload: z.object({ upload_url: z.string(), expires_at: z.string() }),
});

export const adminApplicationSchema = ownApplicationSchema.extend({
  user: z.object({ id: z.string(), email: z.string(), display_name: z.string() }).nullable(),
  attestation_content_type: z.string().nullable(),
  attestation_size_bytes: z.number().nullable(),
  decided_by: z.string().nullable(),
  verification_note: z.string().nullable(),
});
export type AdminApplication = z.infer<typeof adminApplicationSchema>;

const adminPageSchema = z.object({
  items: z.array(adminApplicationSchema),
  next_cursor: z.string().nullable(),
});

const massifsSchema = z.object({ items: z.array(areaSchema.extend({ trail_count: z.number() })) });

export interface ApplicationInput {
  display_name: string;
  bio: string | null;
  languages: string[];
  area_ids: string[];
  years_experience: number;
  certification_label: string;
  contact_url: string | null;
  contact_public: boolean;
  published: boolean;
  attestation: { content_type: AttestationType; size_bytes: number };
}

export const verifiedKey = (areaId: string | null) => ['guide-applications', 'verified', areaId] as const;
export const mineKey = ['guide-applications', 'mine'] as const;
export const adminKey = (status: Status | null) =>
  ['guide-applications', 'admin', status] as const;
export const massifsKey = ['guide-applications', 'massifs'] as const;

const PAGE_LIMIT = 100;
const MAX_PAGES = 20;

export async function fetchVerified(areaId: string | null, signal?: AbortSignal) {
  const items: VerifiedGuide[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const params = new URLSearchParams({ limit: String(PAGE_LIMIT) });
    if (areaId) params.set('area_id', areaId);
    if (cursor) params.set('cursor', cursor);
    const data = await apiFetch(`/api/v1/verified-guides?${params}`, {
      schema: verifiedPageSchema,
      signal,
    });
    items.push(...data.items);
    cursor = data.next_cursor;
    if (!cursor) return items;
  }
  return items;
}

export const fetchMassifs = (signal?: AbortSignal) =>
  apiFetch('/api/v1/areas', { schema: massifsSchema, signal });

export const fetchMine = (signal?: AbortSignal) =>
  apiFetch('/api/v1/me/guide-applications', { schema: ownListSchema, signal });

export const createApplication = (input: ApplicationInput) =>
  apiFetch('/api/v1/me/guide-applications', { method: 'POST', body: input, schema: createdSchema });

export const completeApplication = (id: string) =>
  apiFetch(`/api/v1/me/guide-applications/${encodeURIComponent(id)}/complete`, {
    method: 'POST',
    schema: ownApplicationSchema,
  });

export const setPublished = (id: string, published: boolean) =>
  apiFetch(`/api/v1/me/guide-applications/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: { published },
    schema: ownApplicationSchema,
  });

export const deleteApplication = (id: string) =>
  apiFetch(`/api/v1/me/guide-applications/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: z.unknown(),
  });

/** PUT the file to the presigned URL; any failure becomes an `ApiError`. */
export async function putAttestation(url: string, file: File, type: AttestationType) {
  let response: Response;
  try {
    response = await fetch(url, { method: 'PUT', headers: { 'Content-Type': type }, body: file });
  } catch {
    throw new ApiError('network_error', 0, 'Network request failed.');
  }
  if (!response.ok) throw new ApiError('upload_failed', response.status, 'Upload failed.');
}

export function listAdmin(status: Status | null, cursor: string | null, signal?: AbortSignal) {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (cursor) params.set('cursor', cursor);
  const query = params.toString();
  return apiFetch(`/api/v1/admin/guide-applications${query ? `?${query}` : ''}`, {
    schema: adminPageSchema,
    signal,
  });
}

const adminBase = (id: string) => `/api/v1/admin/guide-applications/${encodeURIComponent(id)}`;

export const attestationLink = (id: string) =>
  apiFetch(`${adminBase(id)}/attestation`, {
    schema: z.object({ url: z.string(), content_type: z.string(), expires_at: z.string() }),
  });

export const decide = (id: string, action: 'approve' | 'reject' | 'revoke', note: string) =>
  apiFetch(`${adminBase(id)}/${action}`, {
    method: 'POST',
    body: { note },
    schema: adminApplicationSchema,
  });
