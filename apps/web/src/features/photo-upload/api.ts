import { z } from 'zod';

import { ApiError, apiFetch } from '@/lib/api';

export const MAX_FILES = 5;
export const MAX_BYTES = 20 * 1024 * 1024;
export const MAX_TEXT = 300;
export const ALLOWED_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/heic'] as const;
export type AllowedType = (typeof ALLOWED_TYPES)[number];

export type PhotoTargetType = 'trail' | 'poi' | 'report' | 'hazard' | 'marking_report';
export interface PhotoTarget {
  type: PhotoTargetType;
  id: string;
}

export const uploadSchema = z.object({
  upload_id: z.string(),
  upload_url: z.string(),
  expires_at: z.string(),
});
export type PhotoUploadTicket = z.infer<typeof uploadSchema>;

export const completeSchema = z.object({
  photo_id: z.string(),
  status: z.literal('processing'),
});

export interface CompleteBody {
  caption: string | null;
  alt_text: string | null;
  /** Present only when the user ticked "Attach the photo location". */
  location?: { lon: number; lat: number } | null;
  taken_at: string | null;
}

export const requestUpload = (file: { type: AllowedType; size: number }, target: PhotoTarget) =>
  apiFetch('/api/v1/photos/uploads', {
    method: 'POST',
    body: { content_type: file.type, size_bytes: file.size, target },
    schema: uploadSchema,
  });

export const completeUpload = (uploadId: string, body: CompleteBody) =>
  apiFetch(`/api/v1/photos/uploads/${encodeURIComponent(uploadId)}/complete`, {
    method: 'POST',
    body,
    schema: completeSchema,
  });

/** PUT to the presigned URL with XHR, because `fetch` cannot report upload progress. */
export function putFile(
  url: string,
  file: File,
  type: AllowedType,
  onProgress: (percent: number) => void,
): Promise<void> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    xhr.setRequestHeader('Content-Type', type);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress(Math.min(100, Math.round((event.loaded / event.total) * 100)));
      }
    };
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(100);
        resolve();
      } else if (xhr.status === 413) {
        reject(new ApiError('file_too_large', 413, 'File too large.'));
      } else {
        reject(new ApiError('upload_failed', xhr.status, 'Upload failed.'));
      }
    };
    xhr.onerror = () => reject(new ApiError('network_error', 0, 'Network request failed.'));
    xhr.onabort = () => reject(new ApiError('network_error', 0, 'Upload aborted.'));
    xhr.send(file);
  });
}
