'use client';

import type { ThemePreference } from '@montaro/tokens';
import { useTranslations } from 'next-intl';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@montaro/ui';
import { useEffect, useRef, useState } from 'react';

import { Link, usePathname, useRouter } from '@/i18n/navigation';
import { markInAppNavigation } from '@/features/landing/LegacyMapHash';
import { SearchPaletteProvider } from '@/features/search/SearchPaletteProvider';

import './app-header.css';
import { ExploreActions } from './ExploreActions';
import { HeaderActions } from './HeaderActions';
import { BoldSafeLabel } from './BoldSafeLabel';
import { useHoverMenu } from './hoverMenu';
import {
  activeShortcut,
  NAV_ITEMS,
  type NavItem,
  SHORTCUT_ICONS,
  startNavigation,
  useNavPathname,
} from './nav-items';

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

/** The Muntaro logo (transparent background, cream letters): made for the dark bar. */
function Logo() {
  return (
    // A plain <img>: a small static file, sized here, with no layout shift.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/montaro-logo.webp"
      srcSet="/brand/montaro-logo.webp 115w, /brand/montaro-logo@2x.webp 229w"
      sizes="115px"
      width={115}
      height={22}
      alt=""
      decoding="async"
      className="hidden h-[22px] w-auto select-none min-[360px]:block"
      draggable={false}
    />
  );
}

/** On very narrow phones there is no room for the whole name: only the mountain M is shown. */
function LogoMark() {
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src="/brand/muntaro-favicon.svg"
      width={28}
      height={28}
      alt=""
      decoding="async"
      className="block size-7 select-none min-[360px]:hidden"
      draggable={false}
    />
  );
}

/** A top-level entry without a submenu: a plain link. */
function NavLink({ item, pathname }: { item: NavItem; pathname: string }) {
  const t = useTranslations('common');
  const page = usePathname();
  const active = activeShortcut(pathname, item) !== null;
  return (
    <Link
      href={item.href}
      aria-current={active ? 'page' : undefined}
      onClick={(event) => startNavigation(item.href, page, event)}
      className="group relative flex min-h-11 cursor-pointer items-center whitespace-nowrap rounded-control px-2 text-[15px] opacity-85 transition-[opacity,color] duration-150 after:absolute after:inset-x-2 after:bottom-2 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-current after:transition-transform after:duration-200 hover:text-chrome-accent hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current/70 aria-[current=page]:opacity-100 aria-[current=page]:after:scale-x-100 aria-[current=page]:after:bg-chrome-accent motion-reduce:after:transition-none lg:px-3"
    >
      <BoldSafeLabel>{t(`nav.${item.key}`)}</BoldSafeLabel>
    </Link>
  );
}

function NavMenu({ item, pathname }: { item: NavItem; pathname: string }) {
  const t = useTranslations('common');
  const page = usePathname();
  const current = activeShortcut(pathname, item);
  const active = current !== null;
  const router = useRouter();
  // With a mouse the menu opens on hover and a click goes to the section's main page.
  const menu = useHoverMenu();
  // Used with a pointer, the menu does not hand focus back to its button when it closes, so a click
  // leaves no ring on the bar; with the keyboard focus returns and the ring shows (#725).
  const byPointer = useRef(false);
  return (
    <DropdownMenu {...menu.root}>
      <DropdownMenuTrigger
        aria-current={active ? 'page' : undefined}
        {...menu.trigger}
        onPointerDown={(event) => {
          byPointer.current = true;
          menu.trigger.onPointerDown(event);
        }}
        onKeyDown={() => {
          byPointer.current = false;
        }}
        onClick={(event) => {
          if (event.detail > 0 && menu.byHover.current) {
            startNavigation(item.href, page);
            menu.setOpen(false);
            router.push(item.href);
          }
        }}
        className="group relative flex min-h-11 cursor-pointer items-center gap-1 whitespace-nowrap rounded-control px-2 text-[15px] opacity-85 transition-[opacity,color] duration-150 after:absolute after:inset-x-2 after:bottom-2 after:h-0.5 after:origin-left after:scale-x-0 after:rounded-full after:bg-current after:transition-transform after:duration-200 hover:text-chrome-accent hover:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current/70 data-[state=open]:text-chrome-accent data-[state=open]:opacity-100 aria-[current=page]:opacity-100 aria-[current=page]:after:scale-x-100 aria-[current=page]:after:bg-chrome-accent motion-reduce:after:transition-none lg:px-3"
      >
        <BoldSafeLabel>{t(`nav.${item.key}`)}</BoldSafeLabel>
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
        {...menu.content}
        onPointerDown={() => {
          byPointer.current = true;
        }}
        onKeyDown={() => {
          byPointer.current = false;
        }}
        onCloseAutoFocus={(event) => {
          menu.content.onCloseAutoFocus(event);
          if (byPointer.current) event.preventDefault();
        }}
        align="start"
        aria-label={t('nav.submenu', { name: t(`nav.${item.key}`) })}
      >
        {item.shortcuts.map((shortcut) => (
          <DropdownMenuItem key={shortcut.href} asChild>
            <Link
              href={shortcut.href}
              aria-current={current === shortcut.href ? 'page' : undefined}
              onClick={(event) => startNavigation(shortcut.href, page, event)}
              className="[&_svg]:text-text-muted data-[highlighted]:[&_svg]:text-brand aria-[current=page]:bg-accent aria-[current=page]:font-semibold aria-[current=page]:text-on-accent aria-[current=page]:[&_svg]:text-on-accent data-[highlighted]:aria-[current=page]:bg-accent"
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
  // The menu marks the clicked item at once, before the new page has loaded (#1292).
  const navPathname = useNavPathname();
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
    <SearchPaletteProvider>
      {explore ? (
        <div className="md:hidden">
          <ExploreActions theme={theme} />
        </div>
      ) : null}
      <header
        className={`z-30 h-14 border-b transition-colors duration-200 motion-reduce:transition-none ${
          clear
            ? 'border-transparent bg-transparent text-white'
            : 'border-transparent bg-chrome text-on-chrome'
        } ${explore ? 'fixed inset-x-0 top-0 hidden md:block' : 'sticky top-0'}`}
      >
        <a
          href="#continut"
          className="sr-only focus:not-sr-only focus:absolute focus:top-2 focus:left-2 focus:z-50 focus:rounded focus:bg-brand focus:px-3 focus:py-2 focus:text-on-brand"
        >
          {t('app.skipToContent')}
        </a>
        <div className="mx-auto flex h-full max-w-[1440px] items-center gap-3 px-4 lg:gap-6">
          <Link
            href="/"
            aria-label={t('nav.logo')}
            className="flex min-h-11 shrink-0 items-center rounded-control focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-current/70"
          >
            <Logo />
            <LogoMark />
          </Link>
          <nav aria-label={t('nav.main')} className="ml-auto hidden min-w-0 md:block">
            <ul className="flex lg:gap-1">
              {NAV_ITEMS.map((item) => (
                <li key={item.key}>
                  {item.shortcuts.length === 0 ? (
                    <NavLink item={item} pathname={navPathname} />
                  ) : (
                    <NavMenu item={item} pathname={navPathname} />
                  )}
                </li>
              ))}
            </ul>
          </nav>
          <div className="shrink-0 md:ml-2">
            <HeaderActions theme={theme} />
          </div>
        </div>
      </header>
    </SearchPaletteProvider>
  );
}
