import type { InventoryCategory, InventoryItem } from './schemas';

export interface InventoryFormValues {
  name: string;
  category: InventoryCategory;
  weight: string;
  notes: string;
  expiresOn: string;
}

export const EMPTY_FORM: InventoryFormValues = {
  name: '',
  category: 'other',
  weight: '',
  notes: '',
  expiresOn: '',
};

export const MAX_WEIGHT_G = 50_000;

export function fromItem(item: InventoryItem): InventoryFormValues {
  return {
    name: item.name,
    category: item.category,
    weight: item.weight_g === null || item.weight_g === undefined ? '' : String(item.weight_g),
    notes: item.notes ?? '',
    expiresOn: item.expires_on ?? '',
  };
}

/** Parsed weight in grams: `null` when empty, `NaN` when not a whole number in range. */
export function parseWeight(value: string): number | null {
  const text = value.trim();
  if (text === '') return null;
  if (!/^\d+$/.test(text)) return Number.NaN;
  const grams = Number(text);
  return grams <= MAX_WEIGHT_G ? grams : Number.NaN;
}

export function validateInventory(
  values: InventoryFormValues,
): Partial<Record<'name' | 'weight' | 'notes', string>> {
  const errors: Partial<Record<'name' | 'weight' | 'notes', string>> = {};
  const name = values.name.trim();
  if (name.length < 1 || name.length > 80) errors.name = 'name';
  if (Number.isNaN(parseWeight(values.weight))) errors.weight = 'weight';
  if (values.notes.length > 500) errors.notes = 'notes';
  return errors;
}
