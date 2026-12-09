import { apiFetch } from '@/lib/api';
import { z } from 'zod';

const courseSchema = z.object({ provider: z.string(), course_id: z.string().nullable() });

/** What to send: exactly one of a trail (by slug) and one of the user's plans. */
export type CourseSource = { trail_slug: string } | { plan_id: string };

export function sendGarminCourse(source: CourseSource, name: string) {
  return apiFetch('/api/v1/integrations/garmin/courses', {
    method: 'POST',
    body: { ...source, name: name.slice(0, 100) },
    schema: courseSchema,
  });
}
