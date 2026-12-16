import type { ChatAuthor } from './api';
import { avatarUrl } from '@/features/account/avatars';

/** Round avatar with a thin ring: the picture when there is one, else the first letter. */
export function ChatAvatar({
  author,
  size = 40,
}: {
  author: Pick<ChatAuthor, 'display_name' | 'avatar'>;
  size?: number;
}) {
  const initial = Array.from(author.display_name.trim())[0]?.toUpperCase() ?? '?';
  const style = { width: size, height: size };
  return author.avatar ? (
    // eslint-disable-next-line @next/next/no-img-element -- a small avatar from the media bucket
    <img
      src={avatarUrl(author.avatar)}
      alt=""
      width={size}
      height={size}
      loading="lazy"
      className="community-avatar-ring shrink-0 rounded-full bg-surface-muted object-cover"
      style={style}
    />
  ) : (
    <span
      aria-hidden="true"
      className="community-avatar-ring inline-flex shrink-0 items-center justify-center rounded-full bg-brand font-semibold text-on-brand"
      style={{ ...style, fontSize: Math.round(size * 0.42) }}
    >
      {initial}
    </span>
  );
}
