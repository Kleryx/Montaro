/** The recording state machine: idle -> recording <-> paused -> finished (and `interrupted` after a restart). */
import {
  applyPoint,
  EMPTY_STATS,
  MOVING_SPEED_MS,
  pointSpeed,
  type Stats,
  type TrackPoint,
} from './stats';

export const AUTO_PAUSE_AFTER_MS = 60_000;

export type RecordingStatus = 'idle' | 'recording' | 'paused' | 'finished' | 'interrupted';
export type PauseReason = 'manual' | 'auto';

export interface MachineState {
  status: RecordingStatus;
  clientId: string | null;
  startedAt: number | null;
  finishedAt: number | null;
  pauseReason: PauseReason | null;
  /** Time of the last point at moving speed; the auto-pause countdown starts here. */
  lastMovingAt: number | null;
  autoPause: boolean;
  stats: Stats;
}

export const INITIAL_STATE: MachineState = {
  status: 'idle',
  clientId: null,
  startedAt: null,
  finishedAt: null,
  pauseReason: null,
  lastMovingAt: null,
  autoPause: true,
  stats: EMPTY_STATS,
};

export type MachineEvent =
  | { type: 'start'; clientId: string; now: number }
  | { type: 'point'; point: TrackPoint }
  | { type: 'tick'; now: number }
  | { type: 'pause'; now: number }
  | { type: 'resume'; now: number }
  | { type: 'finish'; now: number }
  | { type: 'reset' }
  | { type: 'setAutoPause'; value: boolean }
  | {
      type: 'restore';
      status: 'interrupted' | 'finished';
      clientId: string;
      startedAt: number;
      finishedAt: number | null;
      stats: Stats;
    };

function autoPaused(state: MachineState): MachineState {
  return { ...state, status: 'paused', pauseReason: 'auto' };
}

export function reduce(state: MachineState, event: MachineEvent): MachineState {
  switch (event.type) {
    case 'start':
      if (state.status !== 'idle') return state;
      return {
        ...INITIAL_STATE,
        autoPause: state.autoPause,
        status: 'recording',
        clientId: event.clientId,
        startedAt: event.now,
        lastMovingAt: event.now,
      };

    case 'point': {
      const { point } = event;
      if (state.status === 'recording') {
        const moving = pointSpeed(state.stats.last, point) >= MOVING_SPEED_MS;
        const next: MachineState = {
          ...state,
          stats: applyPoint(state.stats, point, true),
          lastMovingAt: moving ? point.t : state.lastMovingAt,
        };
        const idleFor = point.t - (next.lastMovingAt ?? point.t);
        return next.autoPause && idleFor >= AUTO_PAUSE_AFTER_MS ? autoPaused(next) : next;
      }
      if (state.status === 'paused') {
        const moving = pointSpeed(state.stats.last, point) >= MOVING_SPEED_MS;
        const stats = applyPoint(state.stats, point, false);
        if (state.pauseReason === 'auto' && moving) {
          return { ...state, stats, status: 'recording', pauseReason: null, lastMovingAt: point.t };
        }
        return { ...state, stats };
      }
      return state;
    }

    case 'tick':
      // No point arrives while standing still (distance filter), so the clock drives the pause.
      if (
        state.status === 'recording' &&
        state.autoPause &&
        state.lastMovingAt !== null &&
        event.now - state.lastMovingAt >= AUTO_PAUSE_AFTER_MS
      ) {
        return autoPaused(state);
      }
      return state;

    case 'pause':
      if (state.status !== 'recording') return state;
      return { ...state, status: 'paused', pauseReason: 'manual' };

    case 'resume':
      if (state.status !== 'paused' && state.status !== 'interrupted') return state;
      return { ...state, status: 'recording', pauseReason: null, lastMovingAt: event.now };

    case 'finish':
      if (state.status !== 'recording' && state.status !== 'paused' && state.status !== 'interrupted') {
        return state;
      }
      return { ...state, status: 'finished', pauseReason: null, finishedAt: event.now };

    case 'reset':
      return { ...INITIAL_STATE, autoPause: state.autoPause };

    case 'setAutoPause':
      return { ...state, autoPause: event.value };

    case 'restore':
      if (state.status !== 'idle') return state;
      return {
        ...state,
        status: event.status,
        clientId: event.clientId,
        startedAt: event.startedAt,
        finishedAt: event.finishedAt,
        stats: event.stats,
        pauseReason: null,
        lastMovingAt: null,
      };
  }
}
