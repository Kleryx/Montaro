'use client';

import { useTranslations } from 'next-intl';
import { type RefObject, useEffect, useState } from 'react';

interface TocItem {
  id: string;
  label: string;
}

/** Reads the sections of the page (a `section` named by its `h2`) from the rendered column. */
function readSections(root: HTMLElement): { items: TocItem[]; elements: Map<string, HTMLElement> } {
  const items: TocItem[] = [];
  const elements = new Map<string, HTMLElement>();
  for (const section of root.querySelectorAll<HTMLElement>('section[aria-labelledby]')) {
    const heading = document.getElementById(section.getAttribute('aria-labelledby') ?? '');
    const label = heading?.textContent?.trim();
    if (!heading || !label || elements.has(heading.id)) continue;
    // A section nested in another one is not a top-level entry.
    if (section.parentElement?.closest('section[aria-labelledby]')) continue;
    items.push({ id: heading.id, label });
    elements.set(heading.id, section);
  }
  return { items, elements };
}

/**
 * A sticky contents bar for the long trail page (#729): one link per section, the current one
 * marked (not by colour alone), a click scrolls to the section. The list follows the page, so
 * sections that load later or have nothing to show appear or vanish by themselves.
 */
export function TrailToc({ contentRef }: { contentRef: RefObject<HTMLElement | null> }) {
  const t = useTranslations('trail-page');
  const [items, setItems] = useState<TocItem[]>([]);
  const [current, setCurrent] = useState<string | null>(null);

  useEffect(() => {
    const root = contentRef.current;
    if (!root) return;
    let observer: IntersectionObserver | null = null;
    let elements = new Map<string, HTMLElement>();
    const visible = new Set<string>();

    const rebuild = () => {
      const next = readSections(root);
      elements = next.elements;
      setItems((previous) =>
        previous.length === next.items.length &&
        previous.every((item, i) => item.id === next.items[i]?.id && item.label === next.items[i]?.label)
          ? previous
          : next.items,
      );
      observer?.disconnect();
      visible.clear();
      observer = new IntersectionObserver(
        (entries) => {
          for (const entry of entries) {
            const id = [...elements].find(([, el]) => el === entry.target)?.[0];
            if (!id) continue;
            if (entry.isIntersecting) visible.add(id);
            else visible.delete(id);
          }
          // The first visible section in page order is the current one.
          const first = next.items.find((item) => visible.has(item.id));
          if (first) setCurrent(first.id);
        },
        { rootMargin: '-80px 0px -60% 0px' },
      );
      for (const element of elements.values()) observer.observe(element);
    };

    rebuild();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const mutations = new MutationObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(rebuild, 200);
    });
    mutations.observe(root, { childList: true, subtree: true });
    return () => {
      clearTimeout(timer);
      mutations.disconnect();
      observer?.disconnect();
    };
  }, [contentRef]);

  // Keeps the current entry visible inside the scrolling bar.
  useEffect(() => {
    if (!current) return;
    document
      .getElementById(`trail-toc-${current}`)
      ?.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [current]);

  if (items.length < 2) return null;

  const jump = (id: string) => {
    const heading = document.getElementById(id);
    if (!heading) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    heading.scrollIntoView({ block: 'start', behavior: reduce ? 'auto' : 'smooth' });
    // Moves keyboard focus to the section, so the next Tab continues from there.
    heading.setAttribute('tabindex', '-1');
    heading.focus({ preventScroll: true });
    setCurrent(id);
  };

  return (
    <nav
      aria-label={t('toc.label')}
      className="sticky top-0 z-10 -mx-1 border-b border-border bg-surface/95 px-1 py-1 backdrop-blur"
    >
      <ul className="flex gap-1 overflow-x-auto">
        {items.map((item) => (
          <li key={item.id} className="shrink-0">
            <a
              id={`trail-toc-${item.id}`}
              href={`#${item.id}`}
              aria-current={current === item.id ? 'location' : undefined}
              onClick={(event) => {
                event.preventDefault();
                jump(item.id);
              }}
              className="inline-flex min-h-11 items-center rounded-control px-3 text-sm font-medium text-text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus aria-[current=location]:bg-brand aria-[current=location]:font-semibold aria-[current=location]:text-on-brand aria-[current=location]:underline"
            >
              {item.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}
