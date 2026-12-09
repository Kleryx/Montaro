import { z } from 'zod';

import { normalizePhone } from '../sms/phone';

export const MAX_CONTACTS = 3;
export const MAX_NOTES_LENGTH = 500;
export const MAX_NAME_LENGTH = 100;
/** The serialized card must stay under this many bytes (SecureStore limit on some platforms). */
export const MAX_CARD_BYTES = 2048;
export const BLOOD_TYPES = ['A+', 'A-', 'B+', 'B-', 'AB+', 'AB-', '0+', '0-'] as const;

export type BloodType = (typeof BLOOD_TYPES)[number];

export interface EmergencyContact {
  name: string;
  /** Phone number in international format. */
  phone: string;
}

/** Every field is optional: an empty string or null means "not filled in". */
export interface EmergencyCard {
  name: string;
  contacts: EmergencyContact[];
  bloodType: BloodType | null;
  notes: string;
}

export const EMPTY_CARD: EmergencyCard = { name: '', contacts: [], bloodType: null, notes: '' };

export const cardSchema = z.object({
  name: z.string().max(MAX_NAME_LENGTH),
  contacts: z
    .array(z.object({ name: z.string().max(MAX_NAME_LENGTH), phone: z.string().min(1).max(20) }))
    .max(MAX_CONTACTS),
  bloodType: z.enum(BLOOD_TYPES).nullable(),
  notes: z.string().max(MAX_NOTES_LENGTH),
});

/** Size in bytes of a string encoded as UTF-8. */
export function utf8Length(value: string): number {
  let bytes = 0;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    bytes += code < 0x80 ? 1 : code < 0x800 ? 2 : code < 0x10000 ? 3 : 4;
  }
  return bytes;
}

export function serializeCard(card: EmergencyCard): string {
  return JSON.stringify(card);
}

/** Parses stored JSON; returns null when it is not a valid card. */
export function parseCard(raw: string): EmergencyCard | null {
  try {
    const parsed = cardSchema.safeParse(JSON.parse(raw));
    return parsed.success ? parsed.data : null;
  } catch {
    return null;
  }
}

export function isCardEmpty(card: EmergencyCard): boolean {
  return (
    card.name.trim() === '' &&
    card.contacts.length === 0 &&
    card.bloodType === null &&
    card.notes.trim() === ''
  );
}

export type CardProblem =
  | { kind: 'invalid-phone'; index: number }
  | { kind: 'notes-too-long' }
  | { kind: 'too-large' };

/** Trims the fields, drops empty contacts, normalizes phones and checks the limits. */
export function prepareCard(
  draft: EmergencyCard,
): { ok: true; card: EmergencyCard } | { ok: false; problem: CardProblem } {
  const contacts: EmergencyContact[] = [];
  for (const [index, contact] of draft.contacts.entries()) {
    const name = contact.name.trim();
    const rawPhone = contact.phone.trim();
    if (name === '' && rawPhone === '') continue;
    const phone = normalizePhone(rawPhone);
    if (phone === null) return { ok: false, problem: { kind: 'invalid-phone', index } };
    contacts.push({ name, phone });
  }
  const notes = draft.notes.trim();
  if (notes.length > MAX_NOTES_LENGTH) return { ok: false, problem: { kind: 'notes-too-long' } };
  const card: EmergencyCard = {
    name: draft.name.trim(),
    contacts: contacts.slice(0, MAX_CONTACTS),
    bloodType: draft.bloodType,
    notes,
  };
  if (utf8Length(serializeCard(card)) >= MAX_CARD_BYTES) {
    return { ok: false, problem: { kind: 'too-large' } };
  }
  return { ok: true, card };
}
