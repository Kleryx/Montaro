import { FakeMap } from '../../map/__tests__/fakeMaplibre';

/** The map fake of the map feature, with the calls the Explore page makes on top of it. */
export class ExploreFakeMap extends FakeMap {
  static override instances: ExploreFakeMap[] = [];

  readonly layerFilters = new globalThis.Map<string, unknown>();
  readonly fitted: unknown[] = [];
  viewport: [[number, number], [number, number]] = [
    [25.0, 45.0],
    [25.5, 45.4],
  ];
  sourceData: unknown = null;

  constructor(options: ConstructorParameters<typeof FakeMap>[0]) {
    super(options);
    ExploreFakeMap.instances.push(this);
  }

  static override get last(): ExploreFakeMap {
    const last = ExploreFakeMap.instances.at(-1);
    if (!last) throw new Error('No map was created.');
    return last;
  }

  setFilter(layerId: string, filter: unknown): this {
    this.layerFilters.set(layerId, filter);
    return this;
  }

  fitBounds(bounds: unknown, options?: unknown): this {
    this.fitted.push([bounds, options]);
    return this;
  }

  getBounds() {
    return { toArray: () => this.viewport };
  }

  override addSource(id: string, source: unknown): this {
    super.addSource(id, source);
    return this;
  }
}
