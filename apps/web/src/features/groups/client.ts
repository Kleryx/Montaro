import { apiFetch } from '@/lib/api';

import {
  emptySchema,
  groupListSchema,
  groupSchema,
  inviteSchema,
  type Rsvp,
  searchSchema,
} from './schemas';

export const groupsKey = ['groups'] as const;
export const groupKey = (id: string) => ['groups', id] as const;

export interface CreateGroupInput {
  name: string;
  plan_id: string | null;
  trail_id: string | null;
  start_at: string;
  meeting_point: { lon: number; lat: number; label: string } | null;
  notes: string;
}

export interface CheckpointInput {
  name: string;
  lon: number;
  lat: number;
}

export interface RollCallInput {
  checkpoint_id: string;
  taken_at: string;
  present_user_ids: string[];
  absent_user_ids: string[];
}

export const listGroups = (signal?: AbortSignal) =>
  apiFetch('/api/v1/groups', { schema: groupListSchema, signal });

export const getGroup = (id: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/groups/${encodeURIComponent(id)}`, { schema: groupSchema, signal });

export const createGroup = (body: CreateGroupInput) =>
  apiFetch('/api/v1/groups', { method: 'POST', body, schema: groupSchema });

export const deleteGroup = (id: string) =>
  apiFetch(`/api/v1/groups/${encodeURIComponent(id)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });

export const createInvite = (id: string) =>
  apiFetch(`/api/v1/groups/${encodeURIComponent(id)}/invites`, {
    method: 'POST',
    schema: inviteSchema,
  });

export const joinGroup = (token: string) =>
  apiFetch('/api/v1/groups/join', { method: 'POST', body: { token }, schema: groupSchema });

export const sendRsvp = (id: string, status: Rsvp) =>
  apiFetch(`/api/v1/groups/${encodeURIComponent(id)}/rsvp`, {
    method: 'POST',
    body: { status },
    schema: emptySchema,
  });

export const removeMember = (id: string, userId: string) =>
  apiFetch(`/api/v1/groups/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });

export const saveCheckpoints = (id: string, checkpoints: CheckpointInput[]) =>
  apiFetch(`/api/v1/groups/${encodeURIComponent(id)}/checkpoints`, {
    method: 'PUT',
    body: { checkpoints },
    schema: emptySchema,
  });

export const takeRollCall = (id: string, body: RollCallInput) =>
  apiFetch(`/api/v1/groups/${encodeURIComponent(id)}/roll-calls`, {
    method: 'POST',
    body,
    schema: emptySchema,
  });

export const searchTrails = (query: string, signal?: AbortSignal) =>
  apiFetch(`/api/v1/search?q=${encodeURIComponent(query)}&types=trail&limit=8`, {
    schema: searchSchema,
    signal,
  });
