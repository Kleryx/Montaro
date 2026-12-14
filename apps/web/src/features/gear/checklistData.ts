/**
 * Generic gear checklist per trip type. Item keys are the same as the ones used by the gear
 * rules (translated under `gear.items.*`). This is a generic list, not a personalised
 * recommendation, and it is never presented as sufficient or safe.
 */
export const CHECKLIST_FILTERS = [
  'winter',
  'summer',
  'long',
  'short',
  'difficult',
  'technical',
] as const;
export type ChecklistFilter = (typeof CHECKLIST_FILTERS)[number];

export const BASE_ITEMS = ['water', 'first_aid', 'offline_map', 'snacks', 'whistle'] as const;

export const FILTER_ITEMS: Record<ChecklistFilter, readonly string[]> = {
  winter: [
    'hat_gloves',
    'warm_layer',
    'winter_boots',
    'microspikes',
    'gaiters',
    'emergency_blanket',
    'headlamp',
  ],
  summer: ['sun_protection', 'insect_repellent', 'rain_jacket'],
  long: ['headlamp', 'power_bank', 'trekking_poles', 'warm_layer', 'rain_jacket'],
  short: ['rain_jacket'],
  difficult: ['trekking_poles', 'emergency_blanket', 'headlamp', 'power_bank', 'warm_layer'],
  technical: ['helmet', 'via_ferrata_set', 'crampons', 'ice_axe', 'headlamp'],
};

/** Items for the selected filters (combined, no duplicates), base items first. */
export function checklistItems(filters: readonly ChecklistFilter[]): string[] {
  const seen = new Set<string>(BASE_ITEMS);
  const out: string[] = [...BASE_ITEMS];
  for (const f of CHECKLIST_FILTERS) {
    if (!filters.includes(f)) continue;
    for (const key of FILTER_ITEMS[f]) {
      if (!seen.has(key)) {
        seen.add(key);
        out.push(key);
      }
    }
  }
  return out;
}
