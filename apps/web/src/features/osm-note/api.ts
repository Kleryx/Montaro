import { z } from 'zod';

import { apiFetch } from '@/lib/api';

export const MIN_TEXT = 20;
export const MAX_TEXT = 1000;

/** `POST /api/v1/osm-notes`: the id of the new note and its public link on openstreetmap.org. */
export const osmNoteSchema = z.object({
  note_id: z.number(),
  url: z.string(),
});
export type OsmNote = z.infer<typeof osmNoteSchema>;

export interface OsmNoteInput {
  lon: number;
  lat: number;
  text: string;
  trail_slug: string | null;
}

export function sendOsmNote(input: OsmNoteInput): Promise<OsmNote> {
  return apiFetch('/api/v1/osm-notes', { method: 'POST', body: input, schema: osmNoteSchema });
}

/** Only links to the OpenStreetMap site are shown as links. */
export function isOsmNoteUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' && parsed.hostname === 'www.openstreetmap.org';
  } catch {
    return false;
  }
}
