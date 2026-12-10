import { z } from 'zod';

export const sourceUsageSchema = z.object({
  source: z.enum(['user', 'import']),
  photos: z.number().int(),
  bytes: z.number().int(),
  added_30d_photos: z.number().int(),
  added_30d_bytes: z.number().int(),
});
export type SourceUsage = z.infer<typeof sourceUsageSchema>;

export const dayGrowthSchema = z.object({
  date: z.string(),
  photos: z.number().int(),
  bytes: z.number().int(),
});
export type DayGrowth = z.infer<typeof dayGrowthSchema>;

export const bucketReportSchema = z.object({
  run_at: z.string(),
  objects: z.number().int(),
  bytes: z.number().int(),
  rejected_deleted: z.number().int(),
  orphan_photos_deleted: z.number().int(),
  orphan_uploads_deleted: z.number().int(),
});

export const storageStatsSchema = z.object({
  sources: z.array(sourceUsageSchema),
  growth: z.array(dayGrowthSchema),
  photos_total: z.number().int(),
  bytes_total: z.number().int(),
  photos_without_size: z.number().int(),
  bucket: bucketReportSchema.nullable(),
});
export type StorageStats = z.infer<typeof storageStatsSchema>;

/** Human size in binary units, e.g. `1.5 GB`. */
export function formatBytes(bytes: number): string {
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  let value = bytes;
  let unit = 0;
  while (value >= 1024 && unit < units.length - 1) {
    value /= 1024;
    unit += 1;
  }
  const digits = unit === 0 || value >= 100 ? 0 : 1;
  return `${value.toFixed(digits)} ${units[unit]}`;
}
