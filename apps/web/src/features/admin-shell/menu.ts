/** The administration menu: which role sees which section. */

export const ADMIN_ROLES = [
  'moderator',
  'editor',
  'admin',
  'park_admin',
  'hut_keeper',
  'guide',
] as const;
export type AdminRole = (typeof ADMIN_ROLES)[number];

/** Roles that may open `/admin` at all. */
export const ADMIN_ACCESS_ROLES: readonly string[] = ['moderator', 'editor', 'admin', 'park_admin'];

export type SectionKey =
  | 'users'
  | 'moderation'
  | 'trails'
  | 'verification'
  | 'overrides'
  | 'summitRoutes'
  | 'alerts'
  | 'avalanche'
  | 'markingReports'
  | 'imports'
  | 'audit'
  | 'organizations'
  | 'areas'
  | 'areaRules'
  | 'insights'
  | 'photoStorage';

export interface MenuEntry {
  key: SectionKey;
  /** Path below `/admin`. */
  path: string;
  roles: readonly string[];
  children?: MenuEntry[];
}

const EDITORS = ['editor', 'admin'] as const;

export const MENU: readonly MenuEntry[] = [
  { key: 'users', path: 'users', roles: ['admin'] },
  { key: 'moderation', path: 'moderation', roles: ['moderator', 'admin'] },
  {
    key: 'trails',
    path: 'trails',
    roles: EDITORS,
    children: [
      { key: 'verification', path: 'trails/verification', roles: EDITORS },
      { key: 'overrides', path: 'trails/overrides', roles: EDITORS },
      { key: 'summitRoutes', path: 'trails/summit-routes', roles: EDITORS },
    ],
  },
  { key: 'alerts', path: 'alerts', roles: ['editor', 'admin', 'park_admin'] },
  { key: 'avalanche', path: 'avalanche', roles: EDITORS },
  { key: 'markingReports', path: 'marking-reports', roles: ['editor', 'admin', 'park_admin'] },
  { key: 'imports', path: 'imports', roles: ['admin'] },
  { key: 'audit', path: 'audit', roles: ['admin'] },
  { key: 'organizations', path: 'organizations', roles: ['admin'] },
  { key: 'areas', path: 'areas', roles: EDITORS },
  { key: 'areaRules', path: 'areas/rules', roles: ['editor', 'admin', 'park_admin'] },
  { key: 'insights', path: 'insights', roles: ['park_admin', 'admin'] },
  { key: 'photoStorage', path: 'photo-storage', roles: ['admin'] },
];

function allows(entry: MenuEntry, roles: readonly string[]): boolean {
  return entry.roles.some((role) => roles.includes(role));
}

/** The menu entries (and sub-entries) these roles may see. */
export function visibleMenu(roles: readonly string[]): MenuEntry[] {
  return MENU.filter((entry) => allows(entry, roles)).map((entry) =>
    entry.children
      ? { ...entry, children: entry.children.filter((child) => allows(child, roles)) }
      : entry,
  );
}

export function hasAdminAccess(roles: readonly string[]): boolean {
  return roles.some((role) => ADMIN_ACCESS_ROLES.includes(role));
}

function flatten(entries: readonly MenuEntry[]): MenuEntry[] {
  return entries.flatMap((entry) => [entry, ...flatten(entry.children ?? [])]);
}

export function entryForPath(path: string): MenuEntry | undefined {
  return flatten(MENU).find((entry) => entry.path === path);
}

/** Whether these roles may open the section at `path` (below `/admin`). */
export function canAccess(path: string, roles: readonly string[]): boolean {
  const entry = entryForPath(path);
  return entry ? allows(entry, roles) : hasAdminAccess(roles);
}
