import { buildWorkout, type FinishedActivity } from './mapping';
import type {
  EnableResult,
  HealthPort,
  HealthSettingStore,
  SaveResult,
} from './types';

/**
 * Saves finished activities in Apple Health, only while the user keeps the option on.
 * Never reads from Apple Health and never retries a failed write on its own.
 */
export class AppleHealthService {
  private listeners = new Set<() => void>();
  private lastError: SaveResult | null = null;

  constructor(
    private readonly health: HealthPort,
    private readonly settings: HealthSettingStore,
  ) {}

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  /** The outcome of the last write, so the screen can show a failure. */
  getLastResult = (): SaveResult | null => this.lastError;

  isEnabled(): Promise<boolean> {
    return this.settings.isEnabled();
  }

  /** Turns the option on only if the user grants the write permission; a refusal leaves it off. */
  async enable(): Promise<EnableResult> {
    try {
      if (!(await this.health.isAvailable())) return { status: 'error', code: 'unavailable' };
      if (!(await this.health.requestWriteAccess())) {
        await this.settings.setEnabled(false);
        return { status: 'error', code: 'permission_denied' };
      }
      await this.settings.setEnabled(true);
      this.setResult(null);
      return { status: 'enabled' };
    } catch {
      await this.settings.setEnabled(false).catch(() => undefined);
      return { status: 'error', code: 'permission_denied' };
    }
  }

  async disable(): Promise<void> {
    await this.settings.setEnabled(false);
    this.setResult(null);
  }

  /** Call once at the end of a recorded activity. Writes nothing when the option is off. */
  async saveActivity(activity: FinishedActivity): Promise<SaveResult> {
    if (!(await this.settings.isEnabled())) return { status: 'skipped' };
    const workout = buildWorkout(activity);
    if (!workout) {
      const result: SaveResult = { status: 'error', code: 'no_data' };
      this.setResult(result);
      return result;
    }
    try {
      await this.health.saveWorkout(workout);
      const result: SaveResult = { status: 'saved' };
      this.setResult(result);
      return result;
    } catch {
      // One attempt only: the user sees the message and decides.
      const result: SaveResult = { status: 'error', code: 'write_failed' };
      this.setResult(result);
      return result;
    }
  }

  dismissResult(): void {
    this.setResult(null);
  }

  private setResult(result: SaveResult | null): void {
    this.lastError = result;
    this.listeners.forEach((listener) => listener());
  }
}
