'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';

/** Closes the toolbar menu opened last by hover, so only one is open at a time. */
const openMenu: { close: (() => void) | null } = { close: null };

/**
 * A toolbar dropdown that opens on mouse hover and closes a moment after the pointer leaves both
 * the button and the menu. Keyboard and touch keep the usual open-on-press menu.
 */
export function useHoverMenu() {
  const [open, setOpen] = useState(false);
  const byHover = useRef(false);
  // Stays set while the menu closes: if the class changed at that moment, the pop animation would
  // start again on the closing menu and it would flash before it goes (flicker on click).
  const instant = useRef(false);
  const closeNow = useRef(() => setOpen(false));
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  const hoverIn = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(closeTimer.current);
    // Moving to another menu closes the previous one at once, without waiting for its timer.
    if (openMenu.close && openMenu.close !== closeNow.current) openMenu.close();
    openMenu.close = closeNow.current;
    byHover.current = true;
    instant.current = true;
    setOpen(true);
  };
  const hoverOut = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 160);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);

  return {
    open,
    setOpen,
    byHover,
    root: {
      modal: false,
      open,
      onOpenChange: (next: boolean) => {
        byHover.current = false;
        // Only a press that opens the menu brings the pop animation back, never its closing.
        if (next) instant.current = false;
        setOpen(next);
      },
    },
    trigger: {
      onPointerEnter: hoverIn,
      onPointerLeave: hoverOut,
      // A mouse press must not toggle the menu that the hover already opened.
      onPointerDown: (event: PointerEvent) => {
        if (event.pointerType === 'mouse') event.preventDefault();
      },
    },
    content: {
      onPointerEnter: hoverIn,
      onPointerLeave: hoverOut,
      // Opened by hover, focus stays where it was; the keyboard still moves into the menu.
      onOpenAutoFocus: (event: Event) => {
        if (byHover.current) event.preventDefault();
      },
      onCloseAutoFocus: (event: Event) => {
        if (byHover.current) event.preventDefault();
      },
      // Opened by hover it appears at once, with no pop animation.
      className: instant.current ? 'animate-none' : undefined,
    },
  };
}
