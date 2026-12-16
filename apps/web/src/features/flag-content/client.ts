import { z } from 'zod';

import { apiFetch } from '@/lib/api';

/** Photos are not flagged any more (#1025): they are checked before they are shown. */
export const FLAG_TARGET_TYPES = [
  'review',
  'report',
  'hazard',
  'question',
  'answer',
  'marking_report',
  'post',
  'comment',
] as const;
export type FlagTargetType = (typeof FLAG_TARGET_TYPES)[number];

export const FLAG_REASONS = [
  'spam',
  'offensive',
  'wrong_location',
  'personal_data',
  'dangerous_advice',
  'other',
] as const;
export type FlagReason = (typeof FLAG_REASONS)[number];

export const FLAG_TEXT_MAX = 500;

export interface FlagTarget {
  type: FlagTargetType;
  id: string;
}

const createdSchema = z.record(z.string(), z.unknown());

/** `POST /api/v1/flags`: `201` on success, `409 already_flagged`, `401` for anonymous visitors. */
export function sendFlag(target: FlagTarget, reason: FlagReason, text: string) {
  const trimmed = text.trim();
  return apiFetch('/api/v1/flags', {
    method: 'POST',
    body: { target, reason, ...(trimmed ? { text: trimmed } : {}) },
    schema: createdSchema,
  });
}
