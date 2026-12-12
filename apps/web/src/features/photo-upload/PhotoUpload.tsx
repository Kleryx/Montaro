'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Button, Checkbox, Input } from '@montaro/ui';
import type { Marker } from 'maplibre-gl';
import { useTranslations } from 'next-intl';
import { type FormEvent, useEffect, useId, useRef, useState } from 'react';

import { MapView, useMap } from '@/features/map';
import { ApiError } from '@/lib/api';

import {
  ALLOWED_TYPES,
  type AllowedType,
  completeUpload,
  type CompleteBody,
  MAX_FILES,
  MAX_TEXT,
  type PhotoTarget,
  putFile,
  requestUpload,
} from './api';
import { type PhotoLocation, readGpsLocation } from './exif';
import { checkFile } from './validate';

type ItemState = 'ready' | 'uploading' | 'done' | 'error';

interface Item {
  key: number;
  file: File;
  type: AllowedType | null;
  caption: string;
  altText: string;
  state: ItemState;
  progress: number;
  /** Error code shown to the user (a local check or an API error). */
  error: string | null;
  noGps: boolean;
  /** The place of the photo: read from EXIF or chosen on the map. Sent only if the user agrees. */
  pin: PhotoLocation | null;
  /** The EXIF position was already looked up (or the user removed the pin on purpose). */
  exifRead: boolean;
  mapOpen: boolean;
}

const KNOWN_ERRORS = new Set([
  'file_too_large',
  'unsupported_media_type',
  'rate_limited',
  'email_not_verified',
  'unauthorized',
  'upload_not_found',
  'upload_failed',
  'network_error',
]);

function errorCode(error: unknown): string {
  if (error instanceof ApiError) {
    if (error.status === 401) return 'unauthorized';
    if (KNOWN_ERRORS.has(error.code)) return error.code;
    if (error.status === 429) return 'rate_limited';
    if (error.status === 413) return 'file_too_large';
    if (error.status === 415) return 'unsupported_media_type';
    return 'generic';
  }
  return 'generic';
}

/** Errors after which the next files would fail the same way, so the batch stops. */
const STOPS_BATCH = new Set(['rate_limited', 'email_not_verified', 'unauthorized']);

/** West, south, east, north. Without one the map opens on the default view of Romania. */
type Bbox = [number, number, number, number];

/** The bbox of the trail the photos are for, taken from the trail page cache (no extra request). */
function useTargetBbox(target: PhotoTarget): Bbox | null {
  const client = useQueryClient();
  if (target.type !== 'trail') return null;
  for (const [, data] of client.getQueriesData<{ id?: string; bbox?: number[] | null }>({
    queryKey: ['trail'],
  })) {
    if (data && data.id === target.id && data.bbox && data.bbox.length >= 4) {
      return data.bbox.slice(0, 4) as Bbox;
    }
  }
  return null;
}

/** Inside a `MapView`: a click puts the pin, the pin can be dragged, and the view starts on the trail. */
function PinLayer({
  pin,
  bbox,
  onChange,
  centerRef,
}: {
  pin: PhotoLocation | null;
  bbox: Bbox | null;
  onChange: (pin: PhotoLocation) => void;
  centerRef: { current: (() => PhotoLocation | null) | null };
}) {
  const { map, styleVersion } = useMap();
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const initial = useRef(pin);

  useEffect(() => {
    if (!map || styleVersion === 0) return;
    const start = initial.current;
    if (start) {
      map.jumpTo({ center: [start.lon, start.lat], zoom: 14 });
    } else if (bbox) {
      map.fitBounds(
        [
          [bbox[0], bbox[1]],
          [bbox[2], bbox[3]],
        ],
        { padding: 24, animate: false },
      );
    }
    // Only the first load of the style positions the camera; later pins must not move the view.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, styleVersion]);

  useEffect(() => {
    if (!map) return;
    const listener = (event: { lngLat: { lng: number; lat: number } }) =>
      onChangeRef.current({ lon: event.lngLat.lng, lat: event.lngLat.lat });
    map.on('click', listener);
    map.getCanvas().style.cursor = 'crosshair';
    centerRef.current = () => {
      const center = map.getCenter();
      return { lon: center.lng, lat: center.lat };
    };
    return () => {
      map.off('click', listener);
      centerRef.current = null;
    };
  }, [map, centerRef]);

  const lon = pin?.lon;
  const lat = pin?.lat;
  const markerRef = useRef<Marker | null>(null);
  useEffect(() => {
    if (!map) return;
    if (lon === undefined || lat === undefined) {
      markerRef.current?.remove();
      markerRef.current = null;
      return;
    }
    if (markerRef.current) {
      markerRef.current.setLngLat([lon, lat]);
      return;
    }
    let cancelled = false;
    void import('maplibre-gl').then(({ Marker: MapMarker }) => {
      if (cancelled) return;
      const marker = new MapMarker({ color: '#8A4B08', draggable: true })
        .setLngLat([lon, lat])
        .addTo(map);
      marker.on('dragend', () => {
        const at = marker.getLngLat();
        onChangeRef.current({ lon: at.lng, lat: at.lat });
      });
      markerRef.current = marker;
    });
    return () => {
      cancelled = true;
    };
  }, [map, lon, lat]);

  useEffect(
    () => () => {
      markerRef.current?.remove();
      markerRef.current = null;
    },
    [],
  );
  return null;
}

/** The small map where the user picks, moves or removes the place of one photo. */
function PhotoLocationPicker({
  pin,
  bbox,
  onChange,
  onClear,
}: {
  pin: PhotoLocation | null;
  bbox: Bbox | null;
  onChange: (pin: PhotoLocation) => void;
  onClear: () => void;
}) {
  const t = useTranslations('photos');
  const centerRef = useRef<(() => PhotoLocation | null) | null>(null);
  return (
    <div className="flex flex-col gap-2">
      <p className="text-sm text-text-muted">{t('upload.pin.hint')}</p>
      <div
        role="group"
        aria-label={t('upload.pin.mapLabel')}
        className="h-56 overflow-hidden rounded-md border border-border"
      >
        <MapView className="h-full">
          <PinLayer pin={pin} bbox={bbox} onChange={onChange} centerRef={centerRef} />
        </MapView>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          variant="secondary"
          onClick={() => {
            const center = centerRef.current?.();
            if (center) onChange(center);
          }}
        >
          {t('upload.pin.center')}
        </Button>
        <Button type="button" variant="ghost" disabled={!pin} onClick={onClear}>
          {t('upload.pin.clear')}
        </Button>
      </div>
      <p role="status" className="text-sm font-medium">
        {pin
          ? t('upload.pin.set', { lat: pin.lat.toFixed(5), lon: pin.lon.toFixed(5) })
          : t('upload.pin.none')}
      </p>
    </div>
  );
}

export interface PhotoUploadProps {
  target: PhotoTarget;
  /** Called after at least one photo was sent. */
  onUploaded?: () => void;
  onClose?: () => void;
}

/**
 * Photo upload: up to 5 files, checked locally, sent with a presigned PUT (with progress). The
 * location is read from EXIF and sent only when the user ticks "Attach the photo location".
 */
export function PhotoUpload({ target, onUploaded, onClose }: PhotoUploadProps) {
  const t = useTranslations('photos');
  const client = useQueryClient();
  const inputId = useId();
  const counter = useRef(0);
  const [items, setItems] = useState<Item[]>([]);
  const [attachLocation, setAttachLocation] = useState(false);
  const [busy, setBusy] = useState(false);
  const [tooMany, setTooMany] = useState(false);
  const bbox = useTargetBbox(target);

  function patch(key: number, change: Partial<Item>) {
    setItems((all) => all.map((item) => (item.key === key ? { ...item, ...change } : item)));
  }

  function onChoose(files: FileList | null) {
    if (!files) return;
    const incoming = Array.from(files);
    const room = Math.max(0, MAX_FILES - items.length);
    setTooMany(incoming.length > room);
    const added: Item[] = incoming.slice(0, room).map((file) => {
      const checked = checkFile(file);
      counter.current += 1;
      return {
        key: counter.current,
        file,
        type: 'type' in checked ? checked.type : null,
        caption: '',
        altText: '',
        state: 'problem' in checked ? 'error' : 'ready',
        progress: 0,
        error: 'problem' in checked ? checked.problem : null,
        noGps: false,
        pin: null,
        exifRead: false,
        mapOpen: false,
      };
    });
    setItems((all) => [...all, ...added]);
  }

  /** Opens the map of a photo; the EXIF position (if any) becomes the starting pin. */
  async function openMap(item: Item) {
    patch(item.key, { mapOpen: true });
    if (item.exifRead || item.pin) return;
    const found = await readGpsLocation(item.file);
    setItems((all) =>
      all.map((it) =>
        it.key === item.key ? { ...it, exifRead: true, pin: it.pin ?? found } : it,
      ),
    );
  }

  async function sendOne(item: Item): Promise<string | null> {
    if (!item.type) return 'unsupported_media_type';
    patch(item.key, { state: 'uploading', progress: 0, error: null, noGps: false });
    try {
      const ticket = await requestUpload({ type: item.type, size: item.file.size }, target);
      await putFile(ticket.upload_url, item.file, item.type, (progress) =>
        patch(item.key, { progress }),
      );
      const body: CompleteBody = {
        caption: item.caption.trim() || null,
        alt_text: item.altText.trim() || null,
        taken_at: null,
      };
      let noGps = false;
      if (attachLocation) {
        const location = item.pin ?? (item.exifRead ? null : await readGpsLocation(item.file));
        body.location = location;
        noGps = location === null;
      }
      await completeUpload(ticket.upload_id, body);
      patch(item.key, { state: 'done', progress: 100, noGps });
      return null;
    } catch (error) {
      const code = errorCode(error);
      patch(item.key, { state: 'error', error: code });
      return code;
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    let sent = false;
    for (const item of items) {
      if (item.state !== 'ready' && !(item.state === 'error' && item.type)) continue;
      const failure = await sendOne(item);
      if (failure === null) sent = true;
      else if (STOPS_BATCH.has(failure)) break;
    }
    setBusy(false);
    if (sent) {
      await client.invalidateQueries({ queryKey: ['photos'] });
      onUploaded?.();
    }
  }

  const pending = items.filter(
    (item) => item.state === 'ready' || (item.state === 'error' && item.type),
  );
  const allDone = items.length > 0 && items.every((item) => item.state === 'done');

  return (
    <form
      onSubmit={onSubmit}
      aria-labelledby={`${inputId}-title`}
      className="flex flex-col gap-4 rounded-lg border border-border bg-surface p-4"
    >
      <h3 id={`${inputId}-title`} className="text-lg font-semibold">
        {t('upload.title')}
      </h3>

      <div className="flex flex-col gap-1">
        <label
          htmlFor={inputId}
          className="inline-flex min-h-11 w-fit cursor-pointer items-center rounded-full border border-border-strong bg-surface px-4 text-base font-medium text-text focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-focus hover:bg-surface-muted"
        >
          {t('upload.choose')}
        </label>
        <input
          id={inputId}
          type="file"
          multiple
          accept={[...ALLOWED_TYPES, '.heic', '.heif'].join(',')}
          disabled={busy || items.length >= MAX_FILES}
          className="sr-only"
          aria-describedby={`${inputId}-hint`}
          onChange={(event) => {
            onChoose(event.target.files);
            event.target.value = '';
          }}
        />
        <p id={`${inputId}-hint`} className="text-sm text-text-muted">
          {t('upload.hint', { max: MAX_FILES })}
        </p>
        {tooMany ? (
          <p role="alert" className="text-sm font-medium text-critical-text">
            {t('upload.tooMany', { max: MAX_FILES })}
          </p>
        ) : null}
      </div>

      {items.length > 0 ? (
        <ul className="flex flex-col gap-4">
          {items.map((item) => (
            <li
              key={item.key}
              aria-label={t('upload.file', { name: item.file.name })}
              className="flex flex-col gap-3 rounded-md border border-border p-3"
            >
              <div className="flex items-center justify-between gap-3">
                <span className="min-w-0 truncate font-medium">{item.file.name}</span>
                <Button
                  type="button"
                  variant="ghost"
                  disabled={busy && item.state === 'uploading'}
                  aria-label={t('upload.remove', { name: item.file.name })}
                  onClick={() => setItems((all) => all.filter((it) => it.key !== item.key))}
                >
                  <span aria-hidden="true">✕</span>
                </Button>
              </div>
              {item.state !== 'error' || item.type ? (
                <>
                  <Input
                    label={t('upload.caption')}
                    hint={t('upload.captionHint')}
                    maxLength={MAX_TEXT}
                    value={item.caption}
                    disabled={item.state === 'uploading' || item.state === 'done'}
                    onChange={(event) => patch(item.key, { caption: event.target.value })}
                  />
                  <Input
                    label={t('upload.altText')}
                    hint={t('upload.altTextHint')}
                    maxLength={MAX_TEXT}
                    value={item.altText}
                    disabled={item.state === 'uploading' || item.state === 'done'}
                    onChange={(event) => patch(item.key, { altText: event.target.value })}
                  />
                </>
              ) : null}
              {attachLocation && item.type && item.state !== 'uploading' && item.state !== 'done' ? (
                item.mapOpen && item.exifRead ? (
                  <PhotoLocationPicker
                    pin={item.pin}
                    bbox={bbox}
                    onChange={(pin) => patch(item.key, { pin, exifRead: true })}
                    onClear={() => patch(item.key, { pin: null, exifRead: true })}
                  />
                ) : (
                  <Button
                    type="button"
                    variant="secondary"
                    className="w-fit"
                    disabled={busy || item.mapOpen}
                    onClick={() => void openMap(item)}
                  >
                    {t('upload.pin.open')}
                  </Button>
                )
              ) : null}
              {item.state === 'uploading' || item.state === 'done' ? (
                <div className="flex items-center gap-3">
                  <progress
                    className="h-3 flex-1"
                    max={100}
                    value={item.progress}
                    aria-label={t('upload.progress', { name: item.file.name })}
                  />
                  <span className="w-12 text-end text-sm tabular-nums">
                    {t('upload.percent', { percent: item.progress })}
                  </span>
                </div>
              ) : null}
              {item.state === 'done' ? (
                <p role="status" className="text-sm font-medium">
                  {t('upload.done')}
                  {item.noGps ? ` ${t('upload.noGps')}` : ''}
                </p>
              ) : null}
              {item.state === 'error' && item.error ? (
                <p role="alert" className="text-sm font-medium text-critical-text">
                  {t(`upload.errors.${KNOWN_ERRORS.has(item.error) ? item.error : 'generic'}`)}
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}

      <div className="flex flex-col gap-1">
        <Checkbox
          label={t('upload.attachLocation')}
          checked={attachLocation}
          disabled={busy}
          onCheckedChange={(value) => setAttachLocation(value === true)}
        />
        <p className="text-sm text-text-muted">{t('upload.attachLocationHint')}</p>
      </div>

      {allDone ? (
        <p role="status" className="font-medium">
          {t('upload.allDone')}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-3">
        <Button type="submit" disabled={busy || pending.length === 0}>
          {busy ? t('upload.submitting') : t('upload.submit')}
        </Button>
        {onClose ? (
          <Button type="button" variant="secondary" onClick={onClose}>
            {t('upload.close')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
