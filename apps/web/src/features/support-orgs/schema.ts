import { z } from 'zod';

export const ORG_TYPES = ['salvamont', 'park', 'club', 'marking'] as const;
export type OrgType = (typeof ORG_TYPES)[number];

const httpsUrl = z
  .string()
  .url()
  .refine((value) => value.startsWith('https://'), { message: 'https required' });

const MAX_AGE_DAYS = 365;

/** `YYYY-MM-DD`, într-un calendar real. */
const isoDate = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(`${value}T00:00:00Z`)), { message: 'invalid date' });

export const organizationSchema = z.object({
  name: z.string().min(1),
  type: z.enum(ORG_TYPES),
  website: httpsUrl,
  donation_url: httpsUrl.optional(),
  area_ids: z.array(z.string()).default([]),
  verified_at: isoDate,
  verified_by: z.string().min(1),
  source: httpsUrl,
});
export type Organization = z.infer<typeof organizationSchema>;

export const organizationsFileSchema = z.object({ organizations: z.array(organizationSchema) });

/** Verificarea nu poate fi mai veche de un an și nu poate fi în viitor. */
export function verificationProblems(org: Organization, now: Date): string[] {
  const verified = Date.parse(`${org.verified_at}T00:00:00Z`);
  const ageDays = (now.getTime() - verified) / 86_400_000;
  const problems: string[] = [];
  if (ageDays > MAX_AGE_DAYS) problems.push(`${org.name}: verificarea a expirat (${org.verified_at})`);
  if (ageDays < -1) problems.push(`${org.name}: verified_at e în viitor`);
  return problems;
}

/** Validează conținutul fișierului; întoarce lista sau aruncă o eroare cu toate problemele. */
export function parseOrganizations(raw: unknown, now: Date = new Date()): Organization[] {
  const parsed = organizationsFileSchema.safeParse(raw ?? { organizations: [] });
  if (!parsed.success) {
    throw new Error(`content/organizatii.yaml invalid: ${parsed.error.message}`);
  }
  const problems = parsed.data.organizations.flatMap((org) => verificationProblems(org, now));
  if (problems.length > 0) {
    throw new Error(`content/organizatii.yaml: ${problems.join('; ')}`);
  }
  return parsed.data.organizations;
}
