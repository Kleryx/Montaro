/** The 15 mountain drawings in `public/avatars/`; ids match the file names and the API list. */
export const AVATAR_IDS = [
  '01-drumet',
  '02-varf',
  '03-indicator',
  '04-capra',
  '05-cabana',
  '06-padure',
  '07-alpinist',
  '08-floare',
  '09-cort',
  '10-telecabina',
  '11-lup',
  '12-vultur',
  '13-pietre',
  '14-rau',
  '15-poteca',
] as const;

export type AvatarId = (typeof AVATAR_IDS)[number];

export function isAvatarId(value: string | null | undefined): value is AvatarId {
  return value != null && (AVATAR_IDS as readonly string[]).includes(value);
}

export function avatarSrc(id: AvatarId): string {
  return `/avatars/${id}.svg`;
}

/** Key under `account.avatar.names`: the id without its number (`04-capra` -> `capra`). */
export function avatarNameKey(id: AvatarId): string {
  return id.slice(3);
}

/** What an `<img src>` needs for a stored avatar: a drawing id becomes its file, a URL stays. */
export function avatarUrl(value: string): string {
  return isAvatarId(value) ? avatarSrc(value) : value;
}
