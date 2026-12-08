export interface PhotoLocation {
  lon: number;
  lat: number;
}

/**
 * Reads the GPS position from the photo's EXIF, in the browser. Called only after the user ticked
 * "Attach the photo location"; the file never leaves the device for this.
 */
export async function readGpsLocation(file: File): Promise<PhotoLocation | null> {
  try {
    const { gps } = await import('exifr');
    const position = await gps(file);
    if (
      position &&
      Number.isFinite(position.latitude) &&
      Number.isFinite(position.longitude) &&
      Math.abs(position.latitude) <= 90 &&
      Math.abs(position.longitude) <= 180
    ) {
      return { lon: position.longitude, lat: position.latitude };
    }
  } catch {
    // Unreadable EXIF: the photo is uploaded without a location.
  }
  return null;
}
