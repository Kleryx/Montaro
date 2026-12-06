/** Minimal MapLibre GL stand-in for jsdom (aliased as `maplibre-gl` in vitest.config.ts). */
type Listener = (...args: unknown[]) => void;

export class Map {
  private listeners: Record<string, Listener[]> = {};
  readonly options: unknown;

  constructor(options: unknown) {
    this.options = options;
  }

  on(event: string, listener: Listener): this {
    (this.listeners[event] ??= []).push(listener);
    return this;
  }

  off(event: string, listener: Listener): this {
    this.listeners[event] = (this.listeners[event] ?? []).filter((l) => l !== listener);
    return this;
  }

  fire(event: string, ...args: unknown[]): void {
    for (const listener of this.listeners[event] ?? []) listener(...args);
  }

  addControl(): this {
    return this;
  }

  addSource(): this {
    return this;
  }

  addLayer(): this {
    return this;
  }

  getSource(): undefined {
    return undefined;
  }

  setStyle(): this {
    return this;
  }

  remove(): void {
    this.listeners = {};
  }
}

export class Control {
  readonly options: unknown;

  constructor(options?: unknown) {
    this.options = options;
  }
}

export class NavigationControl extends Control {}
export class GeolocateControl extends Control {}
export class AttributionControl extends Control {}

export default { Map, NavigationControl, GeolocateControl, AttributionControl };
