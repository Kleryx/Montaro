'use client';

import type { ReactNode } from 'react';

import { usePathname } from '@/i18n/navigation';

/** Renders its children everywhere except on the full-screen map at `/explore`. */
export function HiddenOnExplore({ children }: { children: ReactNode }) {
  return usePathname() === '/explore' ? null : children;
}
