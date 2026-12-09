import * as ImagePicker from 'expo-image-picker';

import { MAX_PHOTO_BYTES } from './constants';
import { copyPhotoLocally, isPhotoType, type LocalPhoto } from './photos';

export type PickError = 'permissionDenied' | 'tooLarge' | 'unsupported' | 'pickFailed';

export interface PickResult {
  photos: LocalPhoto[];
  /** The first photo that could not be used, if any. */
  error: PickError | null;
}

const EXTENSION_TYPES: Record<string, string> = {
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp',
  heic: 'image/heic',
};

function contentTypeOf(asset: ImagePicker.ImagePickerAsset): string | null {
  const mime = asset.mimeType?.toLowerCase() ?? null;
  if (mime) return mime === 'image/jpg' ? 'image/jpeg' : mime;
  const extension = (asset.fileName ?? asset.uri).split('.').pop()?.toLowerCase() ?? '';
  return EXTENSION_TYPES[extension] ?? null;
}

function numberOf(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

/** The position stored in the photo itself; `null` when the photo has none. */
export function exifLocation(
  exif: Record<string, unknown> | null | undefined,
): { lon: number; lat: number } | null {
  if (!exif) return null;
  const lat = numberOf(exif.GPSLatitude);
  const lon = numberOf(exif.GPSLongitude);
  if (lat === null || lon === null) return null;
  const south = String(exif.GPSLatitudeRef ?? '').toUpperCase() === 'S';
  const west = String(exif.GPSLongitudeRef ?? '').toUpperCase() === 'W';
  const result = { lat: south ? -Math.abs(lat) : lat, lon: west ? -Math.abs(lon) : lon };
  const valid = Math.abs(result.lat) <= 90 && Math.abs(result.lon) <= 180;
  return valid ? result : null;
}

/** `YYYY:MM:DD HH:MM:SS` (device time) as an ISO time; `null` when missing or unreadable. */
export function exifTakenAt(exif: Record<string, unknown> | null | undefined): string | null {
  const raw = exif?.DateTimeOriginal;
  if (typeof raw !== 'string') return null;
  const match = /^(\d{4}):(\d{2}):(\d{2}) (\d{2}):(\d{2}):(\d{2})$/.exec(raw);
  if (!match) return null;
  const [y, mo, d, h, mi, s] = match.slice(1).map(Number) as [number, number, number, number, number, number];
  const date = new Date(y, mo - 1, d, h, mi, s);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function toLocalPhotos(assets: ImagePicker.ImagePickerAsset[], room: number): PickResult {
  const photos: LocalPhoto[] = [];
  let error: PickError | null = null;
  for (const asset of assets.slice(0, room)) {
    const contentType = contentTypeOf(asset);
    if (!isPhotoType(contentType)) {
      error ??= 'unsupported';
      continue;
    }
    if ((asset.fileSize ?? 0) > MAX_PHOTO_BYTES) {
      error ??= 'tooLarge';
      continue;
    }
    try {
      const copy = copyPhotoLocally(asset.uri, contentType);
      if (copy.size > MAX_PHOTO_BYTES) {
        error ??= 'tooLarge';
        continue;
      }
      photos.push({
        uri: copy.uri,
        contentType,
        sizeBytes: copy.size,
        caption: null,
        altText: null,
        // The position is kept here only to be sent if the user ticks „Attach location”.
        location: exifLocation(asset.exif),
        takenAt: exifTakenAt(asset.exif),
      });
    } catch {
      error ??= 'pickFailed';
    }
  }
  return { photos, error };
}

export async function takePhoto(room: number): Promise<PickResult> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) return { photos: [], error: 'permissionDenied' };
  try {
    const result = await ImagePicker.launchCameraAsync({ mediaTypes: ['images'], exif: true });
    return result.canceled ? { photos: [], error: null } : toLocalPhotos(result.assets, room);
  } catch {
    return { photos: [], error: 'pickFailed' };
  }
}

export async function chooseFromGallery(room: number): Promise<PickResult> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) return { photos: [], error: 'permissionDenied' };
  try {
    const result = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ['images'],
      allowsMultipleSelection: room > 1,
      selectionLimit: room,
      exif: true,
    });
    return result.canceled ? { photos: [], error: null } : toLocalPhotos(result.assets, room);
  } catch {
    return { photos: [], error: 'pickFailed' };
  }
}
