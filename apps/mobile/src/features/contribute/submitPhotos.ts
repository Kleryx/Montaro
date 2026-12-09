import { ApiError } from '@/lib/api';

import type { ReportBody, SubmitOutcome } from './api';
import { discardTask, enqueueTask, flushTasks, listTasks, type LocalPhoto } from './photos';

/**
 * Sends a report with photos, or photos of the trail. The task is queued first and sent right
 * away; with no connection it waits, with its photos safe on the phone. A refusal of the server
 * that happens before anything was created is raised, so the form can show it and keep the user's
 * input.
 */
export async function submitWithPhotos(input: {
  slug: string;
  trailId: string;
  report: ReportBody | null;
  photos: LocalPhoto[];
}): Promise<SubmitOutcome> {
  const task = await enqueueTask(input);
  const stop = await flushTasks();
  const current = (await listTasks()).find((item) => item.id === task.id);
  if (!current) return 'sent';
  if (current.reportId === null && (current.error || stop === 'unauthorized')) {
    // Nothing reached the server: the form keeps the photos and the user can try again.
    await discardTask(task.id, true);
    if (current.error) throw new ApiError(current.error.code, 0, current.error.message);
    throw new ApiError('unauthorized', 401, 'Unauthorized.');
  }
  return 'queued';
}
