'use client';

import { Button, Callout } from '@montaro/ui';
import { useFormatter, useTranslations } from 'next-intl';
import { useId, useRef, useState, type ChangeEvent } from 'react';

import { usePlannerStore } from '@/features/planner/store';
import { ApiError } from '@/lib/api';

import { exportGpx, parseGpx, type GpxTrack, type ParseResult } from './api';
import { gpxFileName, sampleUniform } from './geometry';
import { GpxVerification } from './GpxVerification';

type ImportError = 'tooLarge' | 'invalid' | 'empty' | 'failed';

/** The `planner-gpx.errors.*` message of a failed parse. */
export function importErrorKey(error: unknown): ImportError {
  if (error instanceof ApiError) {
    if (error.status === 413 || error.code === 'file_too_large') return 'tooLarge';
    if (error.code === 'invalid_gpx') return 'invalid';
    if (error.code === 'empty_gpx') return 'empty';
  }
  return 'failed';
}

interface Candidate {
  kind: 'track' | 'route';
  /** 1-based position among the tracks (or among the routes) of the file. */
  n: number;
  track: GpxTrack;
}

function candidatesOf(result: ParseResult): Candidate[] {
  return [
    ...result.tracks.map((track, index) => ({ kind: 'track' as const, n: index + 1, track })),
    ...result.routes.map((track, index) => ({ kind: 'route' as const, n: index + 1, track })),
  ].filter(({ track }) => track.geometry.coordinates.length >= 2);
}

function fileStem(name: string): string {
  return name.replace(/\.gpx$/i, '').trim();
}

interface Imported {
  fileName: string;
  candidates: Candidate[];
  selected: number;
  mode: 'exact' | 'snap';
}

export function PlannerGpx() {
  const t = useTranslations('planner-gpx');
  const format = useFormatter();
  const headingId = useId();
  const input = useRef<HTMLInputElement>(null);
  const [parsing, setParsing] = useState(false);
  const [imported, setImported] = useState<Imported | null>(null);
  const [warnings, setWarnings] = useState<ParseResult['warnings']>([]);
  const [importError, setImportError] = useState<ImportError | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportFailed, setExportFailed] = useState(false);

  const geometry = usePlannerStore(
    (state) => state.loadedGeometry ?? state.route?.geometry ?? null,
  );
  const canExport = geometry !== null && geometry.coordinates.length >= 2;

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setParsing(true);
    setImported(null);
    setWarnings([]);
    setImportError(null);
    try {
      const result = await parseGpx(file);
      const candidates = candidatesOf(result);
      if (candidates.length === 0) {
        setImportError('empty');
        return;
      }
      setWarnings(result.warnings);
      // The line shows on the map at once, as an exact line; the check opens next to it.
      load({ fileName: file.name, candidates, selected: 0, mode: 'exact' });
    } catch (error) {
      setImportError(importErrorKey(error));
    } finally {
      setParsing(false);
    }
  }

  const selected = imported ? (imported.candidates[imported.selected] ?? null) : null;

  function loadedName(value: Imported): string {
    const candidate = value.candidates[value.selected];
    if (!candidate) return value.fileName;
    return candidate.track.name ?? (fileStem(value.fileName) || candidateName(candidate));
  }

  function candidateName(candidate: Candidate): string {
    return (
      candidate.track.name ??
      (candidate.kind === 'track'
        ? t('import.unnamedTrack', { n: candidate.n })
        : t('import.unnamedRoute', { n: candidate.n }))
    );
  }

  function load(next: Imported) {
    const candidate = next.candidates[next.selected];
    if (!candidate) return;
    const line = candidate.track.geometry.coordinates;
    const name = candidate.track.name ?? (fileStem(next.fileName) || candidateName(candidate));
    const { loadPlan, profile } = usePlannerStore.getState();
    const toPoint = (position: number[] | undefined) => ({
      lon: position?.[0] ?? 0,
      lat: position?.[1] ?? 0,
    });
    if (next.mode === 'exact') {
      loadPlan({
        name,
        waypoints: [toPoint(line[0]), toPoint(line.at(-1))],
        geometry: { type: 'LineString', coordinates: line },
        profile,
      });
    } else {
      loadPlan({ name, waypoints: sampleUniform(line).map(toPoint), geometry: null, profile });
    }
    setImported(next);
  }

  async function onExport() {
    const state = usePlannerStore.getState();
    const line = state.loadedGeometry ?? state.route?.geometry ?? null;
    if (!line) return;
    setExporting(true);
    setExportFailed(false);
    try {
      const blob = await exportGpx({
        name: (state.name ?? '').trim().slice(0, 120) || t('export.defaultName'),
        geometry: { type: 'LineString', coordinates: line.coordinates },
        waypoints: state.waypoints.map(({ lon, lat }) => ({ lon, lat })),
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = gpxFileName(state.name);
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportFailed(true);
    } finally {
      setExporting(false);
    }
  }

  return (
    <section aria-labelledby={headingId} className="space-y-3">
      <h2 id={headingId} className="text-lg font-semibold">
        {t('heading')}
      </h2>
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" disabled={parsing} onClick={() => input.current?.click()}>
          {t('import.button')}
        </Button>
        <Button
          variant="primary"
          disabled={!canExport || exporting}
          onClick={() => void onExport()}
        >
          {exporting ? t('export.working') : t('export.button')}
        </Button>
      </div>
      <input
        ref={input}
        type="file"
        accept=".gpx,application/gpx+xml"
        aria-label={t('import.fileLabel')}
        tabIndex={-1}
        className="sr-only"
        onChange={(event) => void onFile(event)}
      />
      {!canExport ? <p className="text-sm text-text-muted">{t('export.needsRoute')}</p> : null}

      {parsing ? <p role="status">{t('import.parsing')}</p> : null}

      {importError ? <Callout variant="critical" title={t(`errors.${importError}`)} /> : null}
      {exportFailed ? <Callout variant="critical" title={t('errors.exportFailed')} /> : null}

      {warnings.map((warning, index) =>
        warning.code === 'track_simplified' ? (
          <Callout
            key={`${warning.code}-${index}`}
            variant="info"
            title={t('warnings.trackSimplified', {
              from: Number(warning.details.from_points ?? 0),
              to: Number(warning.details.to_points ?? 0),
            })}
          />
        ) : null,
      )}

      {imported ? (
        <div className="space-y-3">
          <p role="status">
            {t('import.loaded', {
              name: loadedName(imported),
            })}
          </p>
          {imported.candidates.length > 1 ? (
            <fieldset className="space-y-2">
              <legend className="font-semibold">{t('import.choose')}</legend>
              {imported.candidates.map((candidate, index) => (
                <label
                  key={`${candidate.kind}-${candidate.n}`}
                  className="flex min-h-11 cursor-pointer items-center gap-3"
                >
                  <input
                    type="radio"
                    name={`${headingId}-track`}
                    className="size-5"
                    checked={imported.selected === index}
                    onChange={() => load({ ...imported, selected: index })}
                  />
                  <span>
                    {t('import.option', {
                      name: candidateName(candidate),
                      km: format.number(candidate.track.length_m / 1000, {
                        maximumFractionDigits: 1,
                      }),
                      points: candidate.track.points,
                    })}
                  </span>
                </label>
              ))}
            </fieldset>
          ) : null}
          <fieldset className="space-y-2">
            <legend className="font-semibold">{t('import.mode')}</legend>
            <div className="flex flex-wrap gap-2">
              <Button
                variant={imported.mode === 'exact' ? 'primary' : 'secondary'}
                aria-pressed={imported.mode === 'exact'}
                onClick={() => load({ ...imported, mode: 'exact' })}
              >
                {t('import.exact')}
              </Button>
              <Button
                variant={imported.mode === 'snap' ? 'primary' : 'secondary'}
                aria-pressed={imported.mode === 'snap'}
                onClick={() => load({ ...imported, mode: 'snap' })}
              >
                {t('import.snap')}
              </Button>
            </div>
            <p className="text-sm text-text-muted">{t('import.modeHint')}</p>
          </fieldset>
          {selected ? (
            <GpxVerification
              track={selected.track}
              kind={selected.kind}
              n={selected.n}
              mode={imported.mode}
              warnings={warnings}
            />
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
