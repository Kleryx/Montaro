/** A trail line tapped on the map, read from the `trail_lines` vector tile properties (#36). */
export interface TappedTrail {
  trailId: string | null;
  slug: string;
  name: string | null;
  markingShape: string;
  markingColor: string;
  /** Meters; `null` when the tile does not carry it (shown as "unknown"). */
  lengthM: number | null;
  ascentM: number | null;
}

/** Layers of the `trails` group in `@montaro/map-style` that draw the lines. */
export const TRAIL_LINE_LAYERS = [
  'trails-line-solid',
  'trails-line-other',
  'trails-line-alternative',
  'trails-casing',
];

/** Half of the square around the finger tap in which a line counts as touched. */
export const HIT_SLOP_PX = 16;

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() !== '' ? value : null;
}

function num(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? value : null;
}

/** `null` when the feature is not a trail with a slug (nothing to open). */
export function parseTrailFeature(
  properties: Record<string, unknown> | null | undefined,
): TappedTrail | null {
  if (!properties) return null;
  const slug = str(properties.slug);
  if (slug === null) return null;
  return {
    trailId: str(properties.trail_id),
    slug,
    name: str(properties.name),
    markingShape: str(properties.marking_shape) ?? 'unknown',
    markingColor: str(properties.marking_color) ?? 'unknown',
    lengthM: num(properties.length_m),
    ascentM: num(properties.ascent_m),
  };
}

/** The first trail among the features, in the order the map returns them (top-most first). */
export function firstTrail(
  features: readonly { properties?: Record<string, unknown> | null }[],
): TappedTrail | null {
  for (const feature of features) {
    const trail = parseTrailFeature(feature.properties);
    if (trail) return trail;
  }
  return null;
}

/** Half of the square that finds the trails sharing the tapped line (they overlap exactly). */
export const SHARED_LINE_PX = 5;

/** Every trail among the features, once each (by slug), in the order the map returns them. */
export function uniqueTrails(
  features: readonly { properties?: Record<string, unknown> | null }[],
): TappedTrail[] {
  const seen = new Set<string>();
  const result: TappedTrail[] = [];
  for (const feature of features) {
    const trail = parseTrailFeature(feature.properties);
    if (!trail || seen.has(trail.slug)) continue;
    seen.add(trail.slug);
    result.push(trail);
  }
  return result;
}
