import { OfflineManager } from '@maplibre/maplibre-react-native';

import type { Bbox } from './estimate';

export interface PackProgress {
  /** 0 to 100. */
  percentage: number;
  completedBytes: number;
  complete: boolean;
}

export interface PackRequest {
  packName: string;
  /** `file://` URI of the local style (issue #140). */
  styleUri: string;
  bbox: Bbox;
  minZoom: number;
  maxZoom: number;
}

export interface PackHandlers {
  onProgress(progress: PackProgress): void;
  onError(message: string): void;
}

/** The part of MapLibre's offline manager that this feature uses; replaced by a mock in tests. */
export interface PackGateway {
  create(request: PackRequest, handlers: PackHandlers): Promise<void>;
  /** Listens to a pack that already exists; `false` when the pack is gone. */
  attach(packName: string, handlers: PackHandlers): Promise<boolean>;
  pause(packName: string): Promise<boolean>;
  /** `false` when the pack is gone and must be created again. */
  resume(packName: string): Promise<boolean>;
  remove(packName: string): Promise<void>;
}

interface NativePack {
  id: string;
  metadata?: Record<string, unknown>;
  pause(): Promise<void>;
  resume(): Promise<void>;
}

interface NativeStatus {
  state: string;
  percentage: number;
  completedResourceSize: number;
}

function toProgress(status: NativeStatus): PackProgress {
  return {
    percentage: status.percentage,
    completedBytes: status.completedResourceSize,
    complete: status.state === 'complete',
  };
}

async function findPack(packName: string): Promise<NativePack | null> {
  const packs = (await OfflineManager.getPacks()) as unknown as NativePack[];
  return packs.find((pack) => pack.metadata?.name === packName) ?? null;
}

export const mapLibreGateway: PackGateway = {
  async create(request, handlers) {
    await OfflineManager.createPack(
      {
        mapStyle: request.styleUri,
        bounds: [...request.bbox] as [number, number, number, number],
        minZoom: request.minZoom,
        maxZoom: request.maxZoom,
        metadata: { name: request.packName },
      },
      (_pack, status) => handlers.onProgress(toProgress(status as unknown as NativeStatus)),
      (_pack, error) => handlers.onError(error.message),
    );
  },
  async attach(packName, handlers) {
    const pack = await findPack(packName);
    if (!pack) return false;
    await OfflineManager.addListener(
      pack.id,
      (_pack, status) => handlers.onProgress(toProgress(status as unknown as NativeStatus)),
      (_pack, error) => handlers.onError(error.message),
    );
    return true;
  },
  async pause(packName) {
    const pack = await findPack(packName);
    if (!pack) return false;
    await pack.pause();
    return true;
  },
  async resume(packName) {
    const pack = await findPack(packName);
    if (!pack) return false;
    await pack.resume();
    return true;
  },
  async remove(packName) {
    const pack = await findPack(packName);
    if (pack) await OfflineManager.deletePack(pack.id);
  },
};
