import { LABEL_MAX } from './schemas';

export type FormErrors = { label?: string; lat?: string; lon?: string };

/** Parses a coordinate typed by a person: accepts a decimal comma, rejects anything else. */
export function parseCoordinate(text: string, min: number, max: number): number | null {
  const normalized = text.trim().replace(',', '.');
  if (!/^-?\d+(\.\d+)?$/.test(normalized)) return null;
  const value = Number(normalized);
  return value >= min && value <= max ? value : null;
}

/** Keys under `form.errors` for the invalid fields; empty when the form can be sent. */
export function validateZone(input: { label: string; lat: string; lon: string }): FormErrors {
  const errors: FormErrors = {};
  const label = input.label.trim();
  if (label.length === 0) errors.label = 'labelRequired';
  else if (label.length > LABEL_MAX) errors.label = 'labelTooLong';
  if (parseCoordinate(input.lat, -90, 90) === null) errors.lat = 'latInvalid';
  if (parseCoordinate(input.lon, -180, 180) === null) errors.lon = 'lonInvalid';
  return errors;
}
