'use client';

import type { ThemePreference } from '@montaro/tokens';
import { useTranslations } from 'next-intl';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@montaro/ui';
import { type PointerEvent, useEffect, useRef, useState } from 'react';

import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { markInAppNavigation } from '@/features/landing/LegacyMapHash';

import './app-header.css';
import { ExploreActions } from './ExploreActions';
import { HeaderActions } from './HeaderActions';
import { isActive, NAV_ITEMS, type NavItem, SHORTCUT_ICONS } from './nav-items';

/** Height of the bar (`h-14`): the landing hero is under it until its bottom passes this line. */
const BAR_HEIGHT_PX = 56;

/**
 * On the landing page the bar is transparent, with white text, while it lies over the hero photo
 * (#660); once the hero is scrolled past it is opaque, as on every other page.
 */
function useOverLandingHero(landing: boolean): boolean {
  const [over, setOver] = useState(landing);
  useEffect(() => {
    if (!landing) {
      setOver(false);
      return;
    }
    const update = () => {
      const hero = document.getElementById('landing-hero');
      setOver(hero !== null && hero.getBoundingClientRect().bottom > BAR_HEIGHT_PX);
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update);
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [landing]);
  return over;
}

/** Simple mark drawn for Montaro: a peak with a trail-marking band across it. */
function LogoMark() {
  return (
    <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true">
      <path d="M2 27 13 7l5 9 3-4 9 15z" fill="currentColor" />
      <path d="M8.2 18.2 13 9.6l3.4 6.2L13.5 18z" fill="#fff" fillOpacity="0.9" />
      <path d="M6 22h20" stroke="#d93a3a" strokeWidth="2.6" strokeLinecap="square" />
    </svg>
  );
}

/** Closes the toolbar menu opened last by hover, so only one is open at a time. */
let openMenuCloser: (() => void) | null = null;

function NavMenu({ item, pathname }: { item: NavItem; pathname: string }) {
  const t = useTranslations('common');
  const active = isActive(pathname, item.href);
  const router = useRouter();
  // With a mouse the menu opens on hover and closes a moment after the pointer leaves both the
  // button and the menu; a click goes to the section's main page. Keyboard and touch keep the
  // usual open-on-press menu.
  const [open, setOpen] = useState(false);
  const byHover = useRef(false);
  const closeNow = useRef(() => setOpen(false));
  const closeTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const hoverIn = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(closeTimer.current);
    // Moving to another menu closes the previous one at once, without waiting for its timer.
    if (openMenuCloser && openMenuCloser !== closeNow.current) openMenuCloser();
    openMenuCloser = closeNow.current;
    byHover.current = true;
    setOpen(true);
  };
  const hoverOut = (event: PointerEvent) => {
    if (event.pointerType !== 'mouse') return;
    clearTimeout(closeTimer.current);
    closeTimer.current = setTimeout(() => setOpen(false), 160);
  };
  useEffect(() => () => clearTimeout(closeTimer.current), []);
  return (
    <DropdownMenu
      modal={false}
      open={open}
      onOpenChange={(next) => {
        byHover.current = false;
        setOpen(next);
      }}
    >
      <DropdownMenuTrigger
        aria-current={active ? 'page' : undefined}
        onPointerEnter={hoverIn}
        onPointerLeave={hoverOut}
        onPointerDown={(event) => {
          // A mouse press must not toggle the menu that the hover already opened.
          if (event.pointerType === 'mouse') event.preventDefault();
        }}
        onClick={(event) => {
          if (event.detail > 0 && byHover.current) {
            setOpen(false);
            router.push(item.href);
          }
        }}
        className="group relative flex min-h-11 cursor-pointer items-center gap-1 whitespace-nowrap rounded-control px-2 text-[15px] opacity-85 transition-opacity after:absolute after:inset-x-2 after:bottom-2 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-current after:transition-transform after:duration-200 hover:opacity-100 hover:after:scale-x-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current data-[state=open]:opacity-100 data-[state=open]:after:scale-x-100 aria-[current=page]:font-semibold aria-[current=page]:opacity-100 aria-[current=page]:after:scale-x-100 aria-[current=page]:after:bg-[#94F477] motion-reduce:after:transition-none lg:px-3"
      >
        {t(`nav.${item.key}`)}
        <svg
          width="14"
          height="14"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          aria-hidden="true"
          className="opacity-60 group-data-[state=open]:opacity-100"
        >
          <path d="m6 9 6 6 6-6" />
        </svg>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        onPointerEnter={hoverIn}
        onPointerLeave={hoverOut}
        // Opened by hover, focus stays where it was; the keyboard still moves into the menu.
        onOpenAutoFocus={(event) => {
          if (byHover.current) event.preventDefault();
        }}
        onCloseAutoFocus={(event) => {
          if (byHover.current) event.preventDefault();
        }}
        align="start"
        aria-label={t('nav.submenu', { name: t(`nav.${item.key}`) })}
        // Opened by hover it appears at once, with no pop animation.
        className={byHover.current ? 'animate-none' : undefined}
      >
        {item.shortcuts.map((shortcut) => (
          <DropdownMenuItem key={shortcut.href} asChild>
            <Link
              href={shortcut.href}
              aria-current={pathname === shortcut.href ? 'page' : undefined}
              className="aria-[current=page]:font-semibold [&_svg]:text-text-muted data-[highlighted]:[&_svg]:text-brand"
            >
              {SHORTCUT_ICONS[shortcut.key]}
              {t(`nav.sub.${shortcut.key}`)}
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export function AppHeader({ theme }: { theme: ThemePreference }) {
  const t = useTranslations('common');
  const pathname = usePathname();
  const explore = pathname === '/explore';
  // A pathname change means in-app navigation: the landing page must not read a leftover `#map=…`.
  const previousPath = useRef(pathname);
  if (previousPath.current !== pathname) {
    previousPath.current = pathname;
    markInAppNavigation();
  }
  const clear = useOverLandingHero(pathname === '/');
  // The bar is always on top from 768 px, Explore included: there it is fixed and the full-screen
  // map starts under it (`APP_HEADER_HEIGHT`). On phones Explore keeps only the floating actions.
  // Between 768 and 1024 px the gaps and link padding are tighter so the bar fits (#659).
  return (
    <>
      {explore ? (
        <div className="md:hidden">
          <ExploreActions theme={theme} />
        </div>
      ) : null}
      <header
        className={`z-30 h-14 border-b transition-colors duration-200 motion-reduce:transition-none ${
          clear
            ? 'border-transparent bg-transparent text-white'
            : 'border-transparent bg-[#1B2818] text-white'
        } ${explore ? 'fixed inset-x-0 top-0 hidden md:block' : 'sticky top-0'}`}
      >
        <a
          href="#continut"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-brand focus:px-3 focus:py-2 focus:text-on-brand"
        >
          {t('app.skipToContent')}
        </a>
        <div
          className={`mx-auto flex h-full items-center gap-3 px-4 lg:gap-6 ${explore ? '' : 'max-w-7xl'}`}
        >
          <Link
            href="/"
            aria-label={t('nav.logo')}
            className="flex min-h-11 items-center gap-2 rounded-control text-xl font-bold tracking-[-0.02em] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current"
          >
            <LogoMark />
            {t('app.name')}
          </Link>
          <nav aria-label={t('nav.main')} className="ml-auto hidden min-w-0 md:block">
            <ul className="flex lg:gap-1">
              {NAV_ITEMS.map((item) => (
                <li key={item.key}>
                  <NavMenu item={item} pathname={pathname} />
                </li>
              ))}
            </ul>
          </nav>
          <div className="shrink-0 md:ml-2">
            <HeaderActions theme={theme} />
          </div>
        </div>
      </header>
    </>
  );
}
