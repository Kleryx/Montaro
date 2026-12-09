/** The `POST /api/v1/activities` body built from the recorded points. */
import type { TrackPoint } from './stats';
import type { ActivityType, Visibility } from './types';

export const MIN_POINTS = 2;
export const MAX_POINTS = 100_000;
export const MAX_NAME_LENGTH = 120;

export class ActivityPayloadError extends Error {
  readonly code: 'too_few_points' | 'validation_error';
  constructor(code: 'too_few_points' | 'validation_error', message: string) {
    super(message);
    this.name = 'ActivityPayloadError';
    this.code = code;
  }
}

export type PointTuple = [number, number, number | null, number, number | null];

export interface ActivityBody {
  client_id: string;
  type: ActivityType;
  name: string;
  started_at: string;
  points: PointTuple[];
  plan_id: string | null;
  trail_id: string | null;
  visibility: Visibility;
}

/** Keeps the first and last point and spreads the rest evenly when there are more than the server accepts. */
function thin(points: readonly TrackPoint[]): TrackPoint[] {
  if (points.length <= MAX_POINTS) return [...points];
  const out: TrackPoint[] = [];
  const step = (points.length - 1) / (MAX_POINTS - 1);
  for (let i = 0; i < MAX_POINTS; i += 1) out.push(points[Math.round(i * step)]!);
  return out;
}

export function buildActivityBody(input: {
  clientId: string;
  type: ActivityType;
  name: string;
  startedAt: number;
  points: readonly TrackPoint[];
  planId?: string | null;
  trailId?: string | null;
  visibility: Visibility;
}): ActivityBody {
  const name = input.name.trim();
  if (name.length < 1 || name.length > MAX_NAME_LENGTH) {
    throw new ActivityPayloadError('validation_error', 'name must have 1 to 120 characters');
  }
  if (input.points.length < MIN_POINTS) {
    throw new ActivityPayloadError('too_few_points', 'an activity needs at least 2 points');
  }
  return {
    client_id: input.clientId,
    type: input.type,
    name,
    started_at: new Date(input.startedAt).toISOString(),
    points: thin(input.points).map((p): PointTuple => [p.lon, p.lat, p.ele, p.t, p.accuracy]),
    plan_id: input.planId ?? null,
    trail_id: input.trailId ?? null,
    visibility: input.visibility,
  };
}
