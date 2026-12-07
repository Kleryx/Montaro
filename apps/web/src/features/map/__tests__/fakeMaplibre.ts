/** An in-memory MapLibre `Map` for jsdom: keeps sources and layers, records camera calls. */
type Listener = (...args: unknown[]) => void;

interface Registration {
  type: string;
  layers: string[] | null;
  listener: Listener;
}

interface FakeLayer {
  id: string;
  source?: string;
  metadata?: Record<string, unknown>;
}

export interface FakeOptions {
  container: HTMLElement;
  style: { layers: FakeLayer[]; sources: Record<string, unknown> };
  center?: [number, number];
  zoom?: number;
  bounds?: number[];
  maxBounds?: number[][];
}

export class FakeMap {
  static instances: FakeMap[] = [];

  readonly options: FakeOptions;
  readonly calls: Array<[string, ...unknown[]]> = [];
  readonly canvas = document.createElement('canvas');
  sources = new globalThis.Map<string, unknown>();
  layers: FakeLayer[] = [];
  styles: unknown[] = [];
  zoom: number;
  center: { lng: number; lat: number };
  bearing = 0;
  removed = false;
  private registrations: Registration[] = [];

  constructor(options: FakeOptions) {
    this.options = options;
    this.zoom = options.zoom ?? 7;
    const [lng, lat] = options.center ?? [25, 45.9];
    this.center = { lng, lat };
    this.loadStyle(options.style);
    FakeMap.instances.push(this);
  }

  static get last(): FakeMap {
    const last = FakeMap.instances.at(-1);
    if (!last) throw new Error('No map was created.');
    return last;
  }

  private loadStyle(style: FakeOptions['style']): void {
    this.styles.push(style);
    this.sources = new globalThis.Map(Object.entries(style.sources));
    this.layers = [...style.layers];
  }

  on(type: string, layersOrListener: unknown, maybeListener?: Listener): this {
    const layers = typeof layersOrListener === 'function' ? null : (layersOrListener as string[]);
    const listener = (maybeListener ?? layersOrListener) as Listener;
    this.registrations.push({ type, layers: layers && [...layers], listener });
    return this;
  }

  off(type: string, layersOrListener: unknown, maybeListener?: Listener): this {
    const listener = (maybeListener ?? layersOrListener) as Listener;
    this.registrations = this.registrations.filter(
      (entry) => !(entry.type === type && entry.listener === listener),
    );
    return this;
  }

  /** Fires `type`; with `layer`, only the listeners registered for that layer. */
  fire(type: string, event: unknown = {}, layer?: string): void {
    for (const entry of [...this.registrations]) {
      if (entry.type !== type) continue;
      if (layer === undefined ? entry.layers !== null : !entry.layers?.includes(layer)) continue;
      entry.listener(event);
    }
  }

  listenerCount(type: string): number {
    return this.registrations.filter((entry) => entry.type === type).length;
  }

  setStyle(style: FakeOptions['style'], options?: unknown): this {
    this.calls.push(['setStyle', options]);
    this.loadStyle(style);
    return this;
  }

  addSource(id: string, source: unknown): this {
    if (this.sources.has(id)) throw new Error(`Source ${id} exists.`);
    this.sources.set(id, source);
    return this;
  }

  getSource(id: string): unknown {
    return this.sources.get(id);
  }

  removeSource(id: string): this {
    this.sources.delete(id);
    return this;
  }

  addLayer(layer: FakeLayer, beforeId?: string): this {
    if (this.getLayer(layer.id)) throw new Error(`Layer ${layer.id} exists.`);
    const index = beforeId ? this.layers.findIndex((item) => item.id === beforeId) : -1;
    if (index >= 0) this.layers.splice(index, 0, layer);
    else this.layers.push(layer);
    return this;
  }

  getLayer(id: string): FakeLayer | undefined {
    return this.layers.find((layer) => layer.id === id);
  }

  removeLayer(id: string): this {
    this.layers = this.layers.filter((layer) => layer.id !== id);
    return this;
  }

  getCanvas(): HTMLCanvasElement {
    return this.canvas;
  }

  getZoom(): number {
    return this.zoom;
  }

  getCenter(): { lng: number; lat: number } {
    return this.center;
  }

  getBearing(): number {
    return this.bearing;
  }

  zoomIn(options?: unknown): this {
    this.calls.push(['zoomIn', options]);
    return this;
  }

  zoomOut(options?: unknown): this {
    this.calls.push(['zoomOut', options]);
    return this;
  }

  panBy(offset: unknown, options?: unknown): this {
    this.calls.push(['panBy', offset, options]);
    return this;
  }

  easeTo(options: unknown): this {
    this.calls.push(['easeTo', options]);
    return this;
  }

  resetNorthPitch(options?: unknown): this {
    this.calls.push(['resetNorthPitch', options]);
    return this;
  }

  remove(): void {
    this.removed = true;
    this.registrations = [];
  }
}
