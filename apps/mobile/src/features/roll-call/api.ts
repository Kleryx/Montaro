import { z } from 'zod';

import { apiFetch } from '@/lib/api';

import {
  groupListSchema,
  groupSchema,
  inviteSchema,
  type CreateGroupInput,
  type Group,
  type Invite,
  type Rsvp,
} from './schemas';

export const GROUPS_PATH = '/api/v1/groups';
const emptySchema = z.unknown();

const groupPath = (id: string): string => `${GROUPS_PATH}/${encodeURIComponent(id)}`;

export async function fetchGroups(): Promise<Group[]> {
  return (await apiFetch(GROUPS_PATH, { schema: groupListSchema })).items;
}

export function fetchGroup(id: string): Promise<Group> {
  return apiFetch(groupPath(id), { schema: groupSchema });
}

export function createGroup(input: CreateGroupInput): Promise<Group> {
  return apiFetch(GROUPS_PATH, { method: 'POST', body: input, schema: groupSchema });
}

export function createInvite(id: string): Promise<Invite> {
  return apiFetch(`${groupPath(id)}/invites`, { method: 'POST', schema: inviteSchema });
}

export function joinGroup(token: string): Promise<Group> {
  return apiFetch(`${GROUPS_PATH}/join`, { method: 'POST', body: { token }, schema: groupSchema });
}

export async function sendRsvp(id: string, status: Rsvp): Promise<void> {
  await apiFetch(`${groupPath(id)}/rsvp`, { method: 'POST', body: { status }, schema: emptySchema });
}

export async function removeMember(id: string, userId: string): Promise<void> {
  await apiFetch(`${groupPath(id)}/members/${encodeURIComponent(userId)}`, {
    method: 'DELETE',
    schema: emptySchema,
  });
}

export async function deleteGroup(id: string): Promise<void> {
  await apiFetch(groupPath(id), { method: 'DELETE', schema: emptySchema });
}

export async function saveCheckpoints(
  id: string,
  checkpoints: { name: string; lon: number; lat: number }[],
): Promise<void> {
  await apiFetch(`${groupPath(id)}/checkpoints`, {
    method: 'PUT',
    body: { checkpoints },
    schema: emptySchema,
  });
}
