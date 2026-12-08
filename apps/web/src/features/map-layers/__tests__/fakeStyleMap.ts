/** A minimal MapLibre map for jsdom: layers with metadata and `visibility`, and the events the hook uses. */
export interface StyleLayer {
  id: string;
  metadata?: Record<string, unknown>;
  layout?: Record<string, unknown>;
}

type Listener = () => void;

export class FakeStyleMap {
  layers: StyleLayer[];
  private listeners = new Map<string, Set<Listener>>();

  constructor(layers: StyleLayer[]) {
    this.layers = layers.map((layer) => ({ ...layer, layout: { ...layer.layout } }));
  }

  getStyle() {
    return { layers: this.layers };
  }

  getLayoutProperty(id: string, name: string): unknown {
    return this.layers.find((layer) => layer.id === id)?.layout?.[name];
  }

  setLayoutProperty(id: string, name: string, value: unknown): void {
    const layer = this.layers.find((item) => item.id === id);
    if (layer) layer.layout = { ...layer.layout, [name]: value };
  }

  on(type: string, listener: Listener): this {
    const set = this.listeners.get(type) ?? new Set<Listener>();
    set.add(listener);
    this.listeners.set(type, set);
    return this;
  }

  off(type: string, listener: Listener): this {
    this.listeners.get(type)?.delete(listener);
    return this;
  }

  fire(type: string): void {
    for (const listener of [...(this.listeners.get(type) ?? [])]) listener();
  }

  addLayer(layer: StyleLayer): void {
    this.layers.push({ ...layer, layout: { ...layer.layout } });
    this.fire('styledata');
  }

  visibility(id: string): unknown {
    return this.getLayoutProperty(id, 'visibility');
  }
}

export const layer = (id: string, group: string): StyleLayer => ({
  id,
  metadata: { 'montaro:group': group },
});
