/**
 * Photos are copied to the app folder and sent from a queue of their own: an upload needs a
 * presigned URL (so it only runs online) and, for a report, the id the server gives the report.
 * A task first creates its report, and only then uploads its photos, one by one, in order.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { z } from 'zod';

import { ApiError, apiFetch } from '@/lib/api';

import { trailReportSchema, type ReportBody } from './api';
import { PHOTO_TYPES, type PhotoType } from './constants';

const STORAGE_KEY = 'montaro.contribute.photo-tasks';
const PHOTO_DIR = 'contribute-photos';

export interface LocalPhoto {
  uri: string;
  contentType: PhotoType;
  sizeBytes: number;
  caption: string | null;
  altText: string | null;
  /** Only set when the user ticked „Attach location” and the photo has a position. */
  location: { lon: number; lat: number } | null;
  takenAt: string | null;
}

export interface PhotoTask {
  id: string;
  slug: string;
  /** The report to create first; `null` for a photo of the trail itself. */
  report: ReportBody | null;
  reportId: string | null;
  trailId: string;
  photos: LocalPhoto[];
  /** The last error that needs the user (a retry or discard); `null` while the task can go on. */
  error: { code: string; message: string } | null;
}

const uploadStart = z.object({ upload_id: z.string(), upload_url: z.string(), expires_at: z.string() });
const uploadDone = z.object({ photo_id: z.string(), status: z.string() });

export function removeLocalPhoto(uri: string): void {
  removeLocalFile(uri);
}

export function isPhotoType(value: string | null | undefined): value is PhotoType {
  return (PHOTO_TYPES as readonly string[]).includes(value ?? '');
}

/** Copies a picked photo into the app folder, so it survives until it is sent. */
export function copyPhotoLocally(uri: string, contentType: PhotoType): { uri: string; size: number } {
  const dir = new Directory(Paths.document, PHOTO_DIR);
  if (!dir.exists) dir.create({ intermediates: true, idempotent: true });
  const extension = contentType === 'image/jpeg' ? 'jpg' : contentType.slice('image/'.length);
  const name = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}.${extension}`;
  const target = new File(dir, name);
  new File(uri).copy(target);
  return { uri: target.uri, size: target.size };
}

function removeLocalFile(uri: string): void {
  try {
    new File(uri).delete();
  } catch {
    // Already gone: nothing to clean up.
  }
}

async function readTasks(): Promise<PhotoTask[]> {
  const raw = await AsyncStorage.getItem(STORAGE_KEY);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as PhotoTask[]) : [];
  } catch {
    return [];
  }
}

const listeners = new Set<() => void>();

async function writeTasks(tasks: PhotoTask[]): Promise<void> {
  await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(tasks));
  for (const listener of listeners) listener();
}

export function subscribeTasks(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function listTasks(): Promise<PhotoTask[]> {
  return readTasks();
}

async function updateTask(task: PhotoTask): Promise<void> {
  const tasks = await readTasks();
  await writeTasks(tasks.map((item) => (item.id === task.id ? task : item)));
}

export async function discardTask(id: string, keepFiles = false): Promise<void> {
  const tasks = await readTasks();
  if (!keepFiles) {
    for (const task of tasks) {
      if (task.id === id) for (const photo of task.photos) removeLocalFile(photo.uri);
    }
  }
  await writeTasks(tasks.filter((task) => task.id !== id));
}

/** Gives a task that failed another go. */
export async function retryTask(id: string): Promise<void> {
  const tasks = await readTasks();
  await writeTasks(tasks.map((task) => (task.id === id ? { ...task, error: null } : task)));
}

/** Puts a task in the queue. Nothing is sent until `flushTasks` runs. */
export async function enqueueTask(
  input: Omit<PhotoTask, 'id' | 'reportId' | 'error'>,
): Promise<PhotoTask> {
  const task: PhotoTask = {
    ...input,
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    reportId: null,
    error: null,
  };
  const tasks = await readTasks();
  await writeTasks([...tasks, task]);
  return task;
}

async function uploadPhoto(photo: LocalPhoto, target: { type: string; id: string }): Promise<void> {
  const start = await apiFetch('/api/v1/photos/uploads', {
    method: 'POST',
    body: { content_type: photo.contentType, size_bytes: photo.sizeBytes, target },
    schema: uploadStart,
  });
  let blob: Blob;
  try {
    blob = await (await fetch(photo.uri)).blob();
  } catch {
    throw new ApiError('local_file_missing', 0, 'The photo file is no longer on the phone.');
  }
  let put: Response;
  try {
    put = await fetch(start.upload_url, {
      method: 'PUT',
      headers: { 'Content-Type': photo.contentType },
      body: blob,
    });
  } catch {
    throw new ApiError('network_error', 0, 'Network request failed.');
  }
  if (!put.ok) throw new ApiError('upload_failed', put.status, `Upload failed (${put.status}).`);
  await apiFetch(`/api/v1/photos/uploads/${encodeURIComponent(start.upload_id)}/complete`, {
    method: 'POST',
    body: {
      caption: photo.caption,
      alt_text: photo.altText,
      // The location only exists here when the user ticked „Attach location”.
      location: photo.location,
      taken_at: photo.takenAt,
    },
    schema: uploadDone,
  });
}

export type FlushStop = 'offline' | 'unauthorized' | null;

async function runTask(task: PhotoTask): Promise<FlushStop> {
  if (task.error) return null;
  try {
    if (task.report && !task.reportId) {
      const created = await apiFetch(`/api/v1/trails/${encodeURIComponent(task.slug)}/reports`, {
        method: 'POST',
        body: task.report,
        schema: trailReportSchema,
      });
      task.reportId = created.id;
      await updateTask(task);
    }
    const target = task.report
      ? { type: 'report', id: task.reportId ?? '' }
      : { type: 'trail', id: task.trailId };
    // Photos of one task go in order; one that is sent leaves the task.
    while (task.photos.length > 0) {
      const photo = task.photos[0];
      if (!photo) break;
      await uploadPhoto(photo, target);
      removeLocalFile(photo.uri);
      task.photos = task.photos.slice(1);
      await updateTask(task);
    }
    await writeTasks((await readTasks()).filter((item) => item.id !== task.id));
    return null;
  } catch (error) {
    if (error instanceof ApiError) {
      if (error.code === 'network_error') return 'offline';
      if (error.status === 401) return 'unauthorized';
      task.error = { code: error.code, message: error.message };
      await updateTask(task);
      return null;
    }
    throw error;
  }
}

let running: Promise<FlushStop> | null = null;

/** Sends what can be sent, in the order queued; stops at the first missing connection or login. */
export function flushTasks(): Promise<FlushStop> {
  running ??= (async () => {
    try {
      for (const task of await readTasks()) {
        const stop = await runTask(task);
        if (stop) return stop;
      }
      return null;
    } finally {
      running = null;
    }
  })();
  return running;
}
