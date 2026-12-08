import { beforeEach, describe, expect, it } from 'vitest';

import { resetPlanner, usePlannerStore } from '../store';
import { MAX_HISTORY, MAX_WAYPOINTS } from '../types';

const store = () => usePlannerStore.getState();
const coords = () => store().waypoints.map(({ lon, lat }) => [lon, lat]);
const idAt = (index: number) => store().waypoints[index]?.id ?? '';

beforeEach(resetPlanner);

describe('undo și redo', () => {
  it('anulează și reface adăugarea', () => {
    store().addWaypoint(25, 45);
    store().addWaypoint(26, 46);
    store().undo();
    expect(coords()).toEqual([[25, 45]]);
    store().undo();
    expect(coords()).toEqual([]);
    store().redo();
    store().redo();
    expect(coords()).toEqual([
      [25, 45],
      [26, 46],
    ]);
  });

  it('anulează mutarea unui punct', () => {
    store().addWaypoint(25, 45);
    const id = idAt(0);
    store().moveWaypoint(id, 27, 47);
    expect(coords()).toEqual([[27, 47]]);
    store().undo();
    expect(coords()).toEqual([[25, 45]]);
    expect(idAt(0)).toBe(id);
  });

  it('anulează ștergerea unui punct', () => {
    store().addWaypoint(25, 45);
    store().addWaypoint(26, 46);
    store().removeWaypoint(idAt(0));
    expect(coords()).toEqual([[26, 46]]);
    store().undo();
    expect(coords()).toEqual([
      [25, 45],
      [26, 46],
    ]);
  });

  it('anulează inversarea', () => {
    store().addWaypoint(25, 45);
    store().addWaypoint(26, 46);
    store().reverse();
    expect(coords()).toEqual([
      [26, 46],
      [25, 45],
    ]);
    store().undo();
    expect(coords()).toEqual([
      [25, 45],
      [26, 46],
    ]);
  });

  it('anulează schimbarea profilului și a opțiunilor', () => {
    store().setProfile('mtb');
    store().setOption('avoid_roads', false);
    expect(store().profile).toBe('mtb');
    expect(store().options).toEqual({ prefer_marked: true, avoid_roads: false });
    store().undo();
    expect(store().options.avoid_roads).toBe(true);
    store().undo();
    expect(store().profile).toBe('hiking');
    store().redo();
    expect(store().profile).toBe('mtb');
  });

  it('anulează ștergerea totală și o nouă schimbare golește „refă”', () => {
    store().addWaypoint(25, 45);
    store().clear();
    expect(store().waypoints).toEqual([]);
    store().undo();
    expect(coords()).toEqual([[25, 45]]);
    store().undo();
    expect(store().future).toHaveLength(2);
    store().addWaypoint(30, 40);
    expect(store().future).toEqual([]);
  });

  it('o schimbare fără efect nu adaugă pași', () => {
    store().setProfile('hiking');
    store().setOption('prefer_marked', true);
    store().reverse();
    store().clear();
    expect(store().past).toEqual([]);
  });

  it('păstrează cel mult 100 de pași', () => {
    for (let index = 0; index < MAX_HISTORY + 20; index += 1) {
      store().setProfile(index % 2 === 0 ? 'mtb' : 'bicycle');
    }
    expect(store().past).toHaveLength(MAX_HISTORY);
  });
});

describe('puncte', () => {
  it('insertWaypoint pune punctul la poziția cerută', () => {
    store().addWaypoint(1, 1);
    store().addWaypoint(3, 3);
    store().insertWaypoint(1, 2, 2);
    expect(coords()).toEqual([
      [1, 1],
      [2, 2],
      [3, 3],
    ]);
  });

  it('reorderWaypoint mută punctul în listă', () => {
    store().addWaypoint(1, 1);
    store().addWaypoint(2, 2);
    store().reorderWaypoint(0, 1);
    expect(coords()).toEqual([
      [2, 2],
      [1, 1],
    ]);
  });

  it('refuză al 51-lea punct și afișează limita', () => {
    for (let index = 0; index < MAX_WAYPOINTS; index += 1) {
      expect(store().addWaypoint(25 + index / 100, 45)).toBe(true);
    }
    expect(store().addWaypoint(30, 45)).toBe(false);
    expect(store().insertWaypoint(1, 30, 45)).toBe(false);
    expect(store().waypoints).toHaveLength(MAX_WAYPOINTS);
    expect(store().notice).toBe('limit');
    store().removeWaypoint(idAt(0));
    expect(store().notice).toBeNull();
  });

  it('o schimbare șterge ruta veche și eroarea', () => {
    store().addWaypoint(25, 45);
    store().setRouting({ status: 'error', error: { code: 'no_route' } });
    store().addWaypoint(26, 46);
    expect(store().error).toBeNull();
    expect(store().route).toBeNull();
  });
});

describe('loadPlan', () => {
  it('încarcă punctele, profilul și geometria și începe un istoric nou', () => {
    store().addWaypoint(1, 1);
    const geometry = {
      type: 'LineString' as const,
      coordinates: [
        [25, 45],
        [26, 46],
      ],
    };
    store().loadPlan({
      name: 'Bușteni – Omu',
      waypoints: [
        { lon: 25, lat: 45 },
        { lon: 26, lat: 46 },
      ],
      geometry,
      profile: 'running',
    });
    expect(coords()).toEqual([
      [25, 45],
      [26, 46],
    ]);
    expect(store().profile).toBe('running');
    expect(store().name).toBe('Bușteni – Omu');
    expect(store().loadedGeometry).toEqual(geometry);
    expect(store().past).toEqual([]);
    store().addWaypoint(27, 47);
    expect(store().loadedGeometry).toBeNull();
  });
});
