'use client';

import { useEffect } from 'react';

/** Wait before the first tooltip shows; the next ones, while moving along a toolbar, show at once. */
const SHOW_DELAY_MS = 350;
const CHAIN_MS = 500;
const GAP_PX = 8;
const EDGE_PX = 8;

/**
 * Replaces the browser's native `title` tooltips everywhere with Montaro's own: dark pine bubble,
 * small arrow, short fade. It works on any element with a `title`, so the components keep using
 * the plain attribute. On hover (mouse) or keyboard focus the `title` moves to `data-mt-title`, so
 * the browser no longer shows its own box; an element named only by its `title` gets it as
 * `aria-label`, so screen readers still hear it. Touch shows nothing, as before.
 */
export function TitleTooltips() {
  useEffect(() => {
    const bubble = document.createElement('div');
    bubble.className = 'mt-tooltip';
    bubble.setAttribute('aria-hidden', 'true');
    const text = document.createElement('span');
    const arrow = document.createElement('span');
    arrow.className = 'mt-tooltip-arrow';
    bubble.append(text, arrow);
    document.body.append(bubble);

    let target: HTMLElement | null = null;
    let timer: number | undefined;
    let hiddenAt = 0;

    const titleOf = (el: HTMLElement): string | null => {
      const native = el.getAttribute('title');
      if (native !== null) {
        el.removeAttribute('title');
        if (native.trim()) {
          el.dataset.mtTitle = native;
          const named =
            el.hasAttribute('aria-label') ||
            el.hasAttribute('aria-labelledby') ||
            (el.textContent ?? '').trim() !== '';
          if (!named) el.setAttribute('aria-label', native);
        } else {
          delete el.dataset.mtTitle;
        }
      }
      return el.dataset.mtTitle?.trim() || null;
    };

    const place = () => {
      if (!target) return;
      const r = target.getBoundingClientRect();
      const b = bubble.getBoundingClientRect();
      const middle = r.top + r.height / 2;
      // A control pressed against a side of the screen (map buttons) gets its tooltip beside it,
      // so it does not cover the buttons above it.
      const nearRight = window.innerWidth - r.right < EDGE_PX * 3 && r.width < 80;
      const nearLeft = r.left < EDGE_PX * 3 && r.width < 80;
      if (nearRight || nearLeft) {
        const left = nearRight ? r.left - b.width - GAP_PX : r.right + GAP_PX;
        const top = Math.min(
          Math.max(middle - b.height / 2, EDGE_PX),
          window.innerHeight - b.height - EDGE_PX,
        );
        bubble.dataset.side = nearRight ? 'left' : 'right';
        bubble.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
        arrow.style.left = '';
        arrow.style.top = `${Math.round(middle - top)}px`;
        return;
      }
      const below = r.top - b.height - GAP_PX < EDGE_PX;
      const top = below ? r.bottom + GAP_PX : r.top - b.height - GAP_PX;
      const centre = r.left + r.width / 2;
      const left = Math.min(
        Math.max(centre - b.width / 2, EDGE_PX),
        window.innerWidth - b.width - EDGE_PX,
      );
      bubble.dataset.side = below ? 'bottom' : 'top';
      bubble.style.transform = `translate(${Math.round(left)}px, ${Math.round(top)}px)`;
      arrow.style.top = '';
      arrow.style.left = `${Math.round(centre - left)}px`;
    };

    const show = () => {
      if (!target || !target.isConnected) return;
      const label = target.dataset.mtTitle;
      if (!label) return;
      text.textContent = label;
      bubble.dataset.open = 'true';
      place();
    };

    const hide = () => {
      window.clearTimeout(timer);
      if (bubble.dataset.open === 'true') hiddenAt = Date.now();
      delete bubble.dataset.open;
      target = null;
    };

    const start = (el: HTMLElement) => {
      if (el === target) return;
      hide();
      if (!titleOf(el)) return;
      target = el;
      const delay = Date.now() - hiddenAt < CHAIN_MS ? 0 : SHOW_DELAY_MS;
      timer = window.setTimeout(show, delay);
    };

    const find = (node: EventTarget | null): HTMLElement | null =>
      node instanceof Element
        ? (node.closest<HTMLElement>('[title]:not(svg *):not(svg), [data-mt-title]') ?? null)
        : null;

    const onOver = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse') return;
      const el = find(event.target);
      if (el) start(el);
      else if (target) hide();
    };
    const onOut = (event: PointerEvent) => {
      if (!target) return;
      const next = event.relatedTarget;
      if (next instanceof Node && target.contains(next)) return;
      hide();
    };
    const onFocus = (event: FocusEvent) => {
      const el = find(event.target);
      if (el && el === event.target && el.matches(':focus-visible')) start(el);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') hide();
    };

    document.addEventListener('pointerover', onOver);
    document.addEventListener('pointerout', onOut);
    document.addEventListener('focusin', onFocus);
    document.addEventListener('focusout', hide);
    document.addEventListener('pointerdown', hide, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      hide();
      bubble.remove();
      document.removeEventListener('pointerover', onOver);
      document.removeEventListener('pointerout', onOut);
      document.removeEventListener('focusin', onFocus);
      document.removeEventListener('focusout', hide);
      document.removeEventListener('pointerdown', hide, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, []);
  return null;
}
