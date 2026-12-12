'use client';

import dynamic from 'next/dynamic';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';

// The palette is loaded the first time it opens; the header only needs the button.
const SearchPalette = dynamic(() => import('./SearchPalette').then((mod) => mod.SearchPalette), {
  ssr: false,
});

interface PaletteContext {
  open: boolean;
  openPalette: () => void;
  closePalette: () => void;
}

const Context = createContext<PaletteContext | null>(null);

/** True when a key press is going into a field, so `/` is text and not the shortcut. */
function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

/**
 * Owns the search palette of the whole app: opened from the header pill or the magnifier, with
 * `⌘K` / `Ctrl K` from anywhere, or with `/` when no field has the focus.
 */
export function SearchPaletteProvider({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const openPalette = useCallback(() => setOpen(true), []);
  const closePalette = useCallback(() => setOpen(false), []);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setOpen((current) => !current);
      } else if (
        event.key === '/' &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey &&
        !isTyping(event.target)
      ) {
        event.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const value = useMemo(() => ({ open, openPalette, closePalette }), [open, openPalette, closePalette]);
  return (
    <Context.Provider value={value}>
      {children}
      {open ? <SearchPalette onClose={closePalette} /> : null}
    </Context.Provider>
  );
}

export function useSearchPalette(): PaletteContext {
  const value = useContext(Context);
  if (!value) throw new Error('useSearchPalette needs a SearchPaletteProvider.');
  return value;
}
