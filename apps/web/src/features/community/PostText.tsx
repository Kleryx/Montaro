'use client';

import { useTranslations } from 'next-intl';
import { useEffect, useRef, useState } from 'react';

import { Icon } from './ui';

/**
 * The description of a post: three lines, and "more" only when there really is more to read. The
 * post's own page shows all of it from the start.
 */
export function PostText({ name, text, full }: { name: string; text: string; full: boolean }) {
  const t = useTranslations('community');
  const body = useRef<HTMLParagraphElement>(null);
  const [expanded, setExpanded] = useState(false);
  const [clipped, setClipped] = useState(false);

  // How much fits depends on the width of the card, not on the number of letters.
  useEffect(() => {
    const node = body.current;
    if (!node || full || expanded) return;
    const measure = () => setClipped(node.scrollHeight > node.clientHeight + 1);
    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [text, full, expanded]);

  return (
    <div className="px-4 text-[0.9375rem] leading-relaxed sm:px-5">
      <p
        ref={body}
        className={`break-words whitespace-pre-wrap ${full || expanded ? '' : 'line-clamp-3'}`}
      >
        <span className="font-semibold">{name}</span> {text}
      </p>
      {!full && (clipped || expanded) ? (
        <button
          type="button"
          aria-expanded={expanded}
          onClick={() => setExpanded((open) => !open)}
          className="inline-flex min-h-9 items-center gap-1 rounded-md text-sm font-semibold text-text-muted hover:text-text focus-visible:outline-2 focus-visible:outline-focus pointer-coarse:min-h-11"
        >
          <Icon name={expanded ? 'up' : 'down'} className="size-4" />
          {expanded ? t('post.less') : t('post.more')}
        </button>
      ) : null}
    </div>
  );
}
