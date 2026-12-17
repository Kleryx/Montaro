'use client';

import {
  BackpackIcon,
  Button,
  Callout,
  ChatIcon,
  EmptyState,
  ListIcon,
  SearchIcon,
  MountainIcon,
  NoteIcon,
  ShieldIcon,
  SignpostIcon,
  Skeleton,
  SnowflakeIcon,
  SunriseIcon,
  WindIcon,
} from '@montaro/ui';
import { keepPreviousData, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import { useLocale } from 'next-intl';
import { useSearchParams } from 'next/navigation';
import {
  type CSSProperties,
  type ReactNode,
  useCallback,
  useEffect,
  useMemo,
  useState,
} from 'react';

import { usePathname, useRouter } from '@/i18n/navigation';

import {
  CATEGORIES,
  type Category,
  type NewsItem,
  SOURCE_TYPES,
  type SourceType,
  fetchNews,
  newsKey,
} from './api';
import { type NewsKey, newsText } from './messages';
import { PUBLISHER_LOGOS } from './publisher-logos';
import { BlogToTop } from './BlogToTop';
import { SourcePicker } from './SourcePicker';

const TYPE_ICONS: Record<SourceType, ReactNode> = {
  news: <NoteIcon size={16} />,
  salvamont: <ShieldIcon size={16} />,
  blog: <MountainIcon size={16} />,
};

/**
 * Colour and icon of each topic. The label always says the topic; the colour only helps to scan.
 * The colours are dark enough for white icons on them, in the light and the dark theme.
 */
/** Colour, text colour on that colour (`ink`) and icon of each topic. */
const CATEGORY_STYLE: Record<Category, { color: string; ink: string; icon: ReactNode }> = {
  safety: { color: '#C62828', ink: '#FFFFFF', icon: <ShieldIcon size={14} /> },
  weather: { color: '#546E7A', ink: '#FFFFFF', icon: <WindIcon size={14} /> },
  trails: { color: '#F2B705', ink: '#2B2100', icon: <SignpostIcon size={14} /> },
  gear: { color: '#1565C0', ink: '#FFFFFF', icon: <BackpackIcon size={14} /> },
  nature: { color: '#2E7D32', ink: '#FFFFFF', icon: <SunriseIcon size={14} /> },
  winter: { color: '#0288D1', ink: '#FFFFFF', icon: <SnowflakeIcon size={14} /> },
  community: { color: '#6A1B9A', ink: '#FFFFFF', icon: <ChatIcon size={14} /> },
};

function isCategory(value: string | null | undefined): value is Category {
  return value != null && (CATEGORIES as readonly string[]).includes(value);
}

/** A round colour dot with the white icon of the topic. */
function CategoryDot({ category, size = 24 }: { category: Category; size?: number }) {
  const style = CATEGORY_STYLE[category];
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center rounded-full"
      style={{ backgroundColor: style.color, color: style.ink, width: size, height: size }}
    >
      {style.icon}
    </span>
  );
}

/** Sources with a logo in `public/blog-sources/<id>.png` (the site's own icon, 128 px). */
const SOURCE_LOGOS = new Set([
  'alpinet',
  'carpathia',
  'clubul-alpin-roman',
  'digi24',
  'exploregis',
  'google-news',
  'hotnews',
  'mediafax',
  'salvamont',
  'salvamont-brasov',
  'sglm',
  'wwf-romania',
  'zile-si-nopti',
]);

/**
 * The logo of a source on a white rounded tile, so dark or transparent logos read on both themes.
 * Without a logo: the first letters of the name. Decorative: the name is always next to it or in
 * the button's label.
 */
function SourceLogo({
  id,
  name,
  size,
  src,
}: {
  id: string;
  name: string;
  size: number;
  /** Another picture than the source's own (the original site of a Google News item). */
  src?: string;
}) {
  const picture = src ?? (SOURCE_LOGOS.has(id) ? `/blog-sources/${id}.png` : null);
  const initials = name
    .split(/\s+/)
    .filter((word) => /^[A-ZĂÂÎȘȚ0-9]/u.test(word))
    .slice(0, 2)
    .map((word) => word[0])
    .join('');
  return (
    <span
      aria-hidden="true"
      className="inline-flex shrink-0 items-center justify-center overflow-hidden rounded-[22%] bg-white font-bold text-neutral-700 ring-1 ring-black/10"
      style={{ width: size, height: size, fontSize: Math.max(10, Math.round(size * 0.36)) }}
    >
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element -- a tiny local icon, no optimisation needed
        <img
          src={picture}
          alt=""
          width={size}
          height={size}
          className="size-full object-contain p-[8%]"
        />
      ) : (
        initials
      )}
    </span>
  );
}

/** The icon of the original site of an aggregated item, when we have it. */
/** The key of a site: host without `www.`/`m.`/`mobile.`/`amp.` (same as `host_of` in the API). */
function siteHost(url: string): string {
  return new URL(url).hostname.toLowerCase().replace(/^(?:www|m|mobile|amp)\.(?=[^.]+\.[^.]+)/, '');
}

function publisherLogo(url: string | null | undefined): string | undefined {
  if (!url) return undefined;
  try {
    const host = siteHost(url);
    return PUBLISHER_LOGOS.has(host) ? `/blog-sources/publishers/${host}.png` : undefined;
  } catch {
    return undefined;
  }
}

/** A label that keeps the width of its bold version, so choosing a filter never moves the row. */
function StableLabel({ children }: { children: string }) {
  return (
    <span className="inline-grid">
      <span className="[grid-area:1/1]">{children}</span>
      <span aria-hidden="true" className="invisible font-semibold [grid-area:1/1]">
        {children}
      </span>
    </span>
  );
}

/** The number of articles on a filter; while it loads, a faint bar of the same size holds its place. */
function CountSlot({ value }: { value: number | null }) {
  return value === null ? (
    <span
      aria-hidden="true"
      className="inline-block h-2.5 w-5 rounded-full bg-current opacity-15"
    />
  ) : (
    <span className="tabular-nums opacity-70">{value}</span>
  );
}

/** Four squares: the grid view (the UI library has no grid icon). */
function GridIcon() {
  return (
    <svg
      width={20}
      height={20}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="4" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="4" width="6.5" height="6.5" rx="1.5" />
      <rect x="4" y="13.5" width="6.5" height="6.5" rx="1.5" />
      <rect x="13.5" y="13.5" width="6.5" height="6.5" rx="1.5" />
    </svg>
  );
}

/** Articles as cards side by side (grid, the default) or one under the other (list). */
type View = 'grid' | 'list';

function isSourceType(value: string | null): value is SourceType {
  return value !== null && (SOURCE_TYPES as readonly string[]).includes(value);
}

function formatDate(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale === 'en' ? 'en-GB' : 'ro-RO', {
    dateStyle: 'medium',
    timeZone: 'Europe/Bucharest',
  }).format(new Date(iso));
}

/** Type, site and topic chosen on the page, kept in the URL (`?type=…&site=…&category=…`). */
function useNewsFilters() {
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const rawType = searchParams.get('type');
  const type = isSourceType(rawType) ? rawType : null;
  const site = searchParams.get('site')?.toLowerCase() || null;
  const q = searchParams.get('q')?.trim() || null;
  const rawCategory = searchParams.get('category');
  const category = isCategory(rawCategory) ? rawCategory : null;
  const view: View = searchParams.get('view') === 'list' ? 'list' : 'grid';

  const write = useCallback(
    (next: {
      type?: SourceType | null;
      site?: string | null;
      q?: string | null;
      category?: Category | null;
      view?: View | null;
    }) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [key, value] of Object.entries(next) as [string, string | null][]) {
        if (value) params.set(key, value);
        else params.delete(key);
      }
      const query = params.toString();
      router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, router, searchParams],
  );

  return { type, site, category, q, view, write };
}

export function NewsPage() {
  const locale = useLocale();
  const t = (key: NewsKey, values?: Record<string, string>) => newsText(locale, key, values);
  const { type, site, category, q, view, write } = useNewsFilters();
  const clearAll = () => write({ type: null, site: null, category: null, q: null });
  const query = useInfiniteQuery({
    queryKey: newsKey({ type, site, category, q }),
    queryFn: ({ pageParam, signal }) => fetchNews({ type, site, category, q }, pageParam, signal),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next_cursor,
    // The tabs and the list stay while the next filter loads, so the bar does not jump.
    placeholderData: keepPreviousData,
  });
  const loaded = query.data !== undefined;
  // All the sites, whatever the filters: the list at the bottom of the page.
  const everything = useQuery({
    queryKey: [...newsKey({ type: null, site: null, category: null }), 'sites'],
    queryFn: ({ signal }) => fetchNews({ type: null, site: null, category: null }, null, signal),
    staleTime: 5 * 60_000,
  });

  const pages = query.data?.pages ?? [];
  const items = pages.flatMap((page) => page.items);
  const allSources = useMemo(() => pages[0]?.sources ?? [], [pages]);
  const total = pages[0]?.total ?? null;
  const totalAll = pages[0]?.total_all ?? null;
  const typeName = (value: string) => t(`type_${value}` as NewsKey);
  const categoryName = (value: Category) => t(`category_${value}` as NewsKey);

  // The counts of the first page, each computed with the other filters applied.
  const counts = pages[0]?.counts ?? null;
  // A type without articles is hidden: its tab would only lead to an empty list.
  // Every type stays in place (a type without articles is dimmed, not hidden): no jump on load.
  const types = SOURCE_TYPES;
  const sites = counts?.sites ?? [];
  const chosenSite = sites.find((s) => s.host === site);
  const siteLogo = (s: { host: string; source_id: string | null; name: string }) =>
    s.source_id ? (
      <SourceLogo id={s.source_id} name={s.name} size={22} />
    ) : (
      <SourceLogo id={s.host} name={s.name} size={22} src={publisherLogo(`https://${s.host}/`)} />
    );
  const filtered = type !== null || site !== null || category !== null || q !== null;

  // Every site the articles come from, A to Z; a configured source with no article yet
  // (or an aggregator, such as Google News) is listed too, so the credit is complete.
  const footerSites = useMemo(() => {
    const rows = new Map<
      string,
      { host: string; name: string; url: string; count: number; logo: ReactNode }
    >();
    for (const s of everything.data?.counts?.sites ?? []) {
      rows.set(s.host, {
        host: s.host,
        name: s.name,
        url: `https://${s.host}/`,
        count: s.count,
        logo: s.source_id ? (
          <SourceLogo id={s.source_id} name={s.name} size={20} />
        ) : (
          <SourceLogo
            id={s.host}
            name={s.name}
            size={20}
            src={publisherLogo(`https://${s.host}/`)}
          />
        ),
      });
    }
    for (const s of allSources) {
      const host = siteHost(s.url);
      if (rows.has(host)) continue;
      rows.set(host, {
        host,
        name: s.name,
        url: s.url,
        count: 0,
        logo: <SourceLogo id={s.id} name={s.name} size={20} />,
      });
    }
    return [...rows.values()].sort((a, b) => a.name.localeCompare(b.name, locale));
  }, [everything.data, allSources, locale]);

  const tab = (active: boolean) =>
    `mt-press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full px-4 text-sm transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
      active
        ? 'border border-transparent bg-brand font-semibold text-on-brand'
        : 'border border-border-strong bg-surface text-text enabled:hover:bg-surface-muted'
    } disabled:cursor-not-allowed disabled:opacity-40`;

  return (
    <section className="mx-auto max-w-page py-6">
      <BlogToTop />
      <header>
        <h1 className="text-3xl font-bold">{t('title')}</h1>
      </header>

      <div className="sticky top-0 z-10 mt-4 bg-bg py-3">
        <div
          role="group"
          aria-label={t('typeLabel')}
          className="flex gap-2 overflow-x-auto pb-0.5 [scrollbar-width:none]"
        >
          <button
            type="button"
            aria-pressed={type === null}
            className={tab(type === null)}
            onClick={() => write({ type: null })}
          >
            <ListIcon size={16} />
            <StableLabel>{t('allTypes')}</StableLabel>
          </button>
          {types.map((value) => (
            <button
              key={value}
              type="button"
              aria-pressed={type === value}
              disabled={counts !== null && (counts.types[value] ?? 0) === 0 && type !== value}
              className={tab(type === value)}
              onClick={() => write({ type: value })}
            >
              {TYPE_ICONS[value]}
              <StableLabel>{typeName(value)}</StableLabel>
              <CountSlot value={counts ? (counts.types[value] ?? 0) : null} />
            </button>
          ))}
        </div>
        <div
          role="group"
          aria-label={t('categoryLabel')}
          className="mt-2 flex gap-1.5 overflow-x-auto pb-0.5 [scrollbar-width:none]"
        >
          {CATEGORIES.map((value) => {
            const active = category === value;
            const count = counts?.categories[value];
            const empty = count === 0 && !active;
            return (
              <button
                key={value}
                type="button"
                aria-pressed={active}
                disabled={empty}
                onClick={() => write({ category: active ? null : value })}
                className={`mt-press inline-flex min-h-11 shrink-0 items-center gap-2 rounded-full border py-1 pl-1.5 pr-3.5 text-sm transition-[background-color,opacity] focus-visible:outline-2 focus-visible:outline-offset-2 disabled:cursor-not-allowed disabled:opacity-40 ${
                  active
                    ? 'border-transparent font-semibold'
                    : 'border-border bg-surface text-text enabled:hover:bg-surface-muted'
                }`}
                style={
                  active
                    ? {
                        backgroundColor: CATEGORY_STYLE[value].color,
                        color: CATEGORY_STYLE[value].ink,
                      }
                    : undefined
                }
              >
                <CategoryDot category={value} size={28} />
                <StableLabel>{categoryName(value)}</StableLabel>
                <CountSlot value={count ?? null} />
              </button>
            );
          })}
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 sm:gap-4">
          <ArticleSearch
            value={q}
            onSearch={(value) => write({ q: value })}
            label={t('searchArticles')}
            clearLabel={t('clearSearch')}
          />
          {!counts || sites.length > 1 || site ? (
            <SourcePicker
              className="w-full sm:w-80"
              label={t('filterLabel')}
              allLabel={t('allSources')}
              searchLabel={t('searchSources')}
              noMatch={t('noSourceMatch')}
              value={site}
              onChange={(value) => write({ site: value })}
              options={[
                // The chosen site stays in the list even when the other filters leave it empty.
                ...(site && !chosenSite
                  ? [{ value: site, label: site, count: 0, icon: <ListIcon size={18} /> }]
                  : []),
                ...sites.map((s) => ({
                  value: s.host,
                  label: s.name,
                  count: s.count,
                  icon: siteLogo(s),
                })),
              ]}
            />
          ) : null}
          <div
            role="group"
            aria-label={t('viewLabel')}
            className="order-last inline-flex gap-0.5 rounded-full bg-surface-muted p-1 sm:ml-auto"
          >
            {(['grid', 'list'] as const).map((value) => (
              <button
                key={value}
                type="button"
                aria-pressed={view === value}
                aria-label={t(value === 'grid' ? 'viewGrid' : 'viewList')}
                title={t(value === 'grid' ? 'viewGrid' : 'viewList')}
                onClick={() => write({ view: value === 'list' ? 'list' : null })}
                className={`inline-flex size-11 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 ${
                  view === value
                    ? 'bg-surface text-text shadow-[0_1px_3px_rgba(0,0,0,0.12)]'
                    : 'text-text-muted hover:text-text'
                }`}
              >
                {value === 'grid' ? <GridIcon /> : <ListIcon size={20} />}
              </button>
            ))}
          </div>
          {loaded || filtered ? (
            <p
              className="flex flex-wrap items-center gap-x-2 text-sm text-text-muted"
              role="status"
            >
              {total != null ? (
                <span className="font-medium text-text tabular-nums">
                  {t('counter', { shown: String(items.length), total: String(total) })}
                  {filtered && totalAll != null && totalAll !== total ? (
                    <span className="font-normal text-text-muted">
                      {' · '}
                      {t('counterAll', { all: String(totalAll) })}
                    </span>
                  ) : null}
                </span>
              ) : null}
              <span>
                {!loaded || !filtered
                  ? null
                  : site
                    ? t('showingSource', { name: chosenSite?.name ?? site })
                    : type
                      ? t('showingTypeOnly', { type: typeName(type) })
                      : null}
                {category ? ` ${t('showingCategory', { category: categoryName(category) })}` : null}
                {q ? ` ${t('showingSearch', { q })}` : null}
              </span>
              {filtered ? (
                <button
                  type="button"
                  className="min-h-11 font-medium text-text underline underline-offset-2"
                  onClick={clearAll}
                >
                  {t('clearFilters')}
                </button>
              ) : null}
            </p>
          ) : null}
        </div>
      </div>

      {query.isPending ? (
        <ul
          className={
            view === 'grid'
              ? 'mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3'
              : 'mt-6 flex flex-col gap-4'
          }
          aria-busy="true"
        >
          {[0, 1, 2].map((index) => (
            <li key={index} className="rounded-xl border border-border p-5">
              <Skeleton className="h-4 w-40" label={index === 0 ? t('loading') : undefined} />
              <Skeleton className="mt-3 h-6 w-3/4" />
              <Skeleton className="mt-3 h-4 w-full" />
              <Skeleton className="mt-2 h-4 w-2/3" />
            </li>
          ))}
        </ul>
      ) : query.isError ? (
        <div className="mt-6" role="alert">
          <Callout variant="warning" title={t('error')} />
          <Button variant="secondary" className="mt-3" onClick={() => void query.refetch()}>
            {t('retry')}
          </Button>
        </div>
      ) : items.length === 0 ? (
        <EmptyState
          className="mt-6"
          headingLevel={2}
          title={filtered ? t('emptyFiltered') : t('empty')}
          action={
            filtered ? (
              <Button variant="secondary" onClick={clearAll}>
                {t('clearFilters')}
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul
          className={
            view === 'grid'
              ? 'mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3'
              : 'mt-6 flex flex-col gap-4'
          }
        >
          {items.map((item) => (
            <ArticleCard
              key={item.id}
              item={item}
              locale={locale}
              t={t}
              categoryName={categoryName}
              view={view}
            />
          ))}
        </ul>
      )}

      {query.hasNextPage ? (
        <div className="mt-6 flex justify-center">
          <Button
            variant="secondary"
            disabled={query.isFetchingNextPage}
            onClick={() => void query.fetchNextPage()}
          >
            {query.isFetchingNextPage ? t('loadingMore') : t('loadMore')}
          </Button>
        </div>
      ) : null}

      {/* Where the articles come from: every configured site, with a link to it. */}
      {footerSites.length > 0 ? (
        <footer className="mt-10 border-t border-border pt-5 text-sm">
          <h2 className="font-semibold">{t('sourcesTitle')}</h2>
          <p className="mt-1 text-text-muted">
            {t('sourcesNote')} {t('sourcesCount', { count: String(footerSites.length) })}
          </p>
          {/* Endless vertical scroll: the list twice, one under the other, moved up by one copy
              and started again; about three rows show, faded at the top and bottom. It stops
              on hover or focus, and does not move for people who asked for reduced motion. */}
          <div
            className="news-marquee group/marquee relative mt-4 h-[132px] overflow-hidden motion-reduce:h-auto motion-reduce:overflow-visible"
            style={
              {
                '--marquee-duration': `${Math.max(12, footerSites.length * 0.2)}s`,
                maskImage:
                  'linear-gradient(to bottom, transparent, #000 22%, #000 78%, transparent)',
                WebkitMaskImage:
                  'linear-gradient(to bottom, transparent, #000 22%, #000 78%, transparent)',
              } as CSSProperties
            }
          >
            <div className="news-marquee-track">
              {[0, 1].map((copy) => (
                <ul
                  key={copy}
                  aria-hidden={copy === 1 ? true : undefined}
                  className={`flex flex-wrap gap-1.5 pb-1.5 ${copy === 1 ? 'motion-reduce:hidden' : ''}`}
                >
                  {footerSites.map((s) => (
                    <li key={s.host}>
                      <a
                        href={s.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        title={s.host}
                        tabIndex={copy === 1 ? -1 : undefined}
                        className="mt-press inline-flex min-h-9 items-center gap-1.5 rounded-full border border-border bg-bg py-1 pl-1 pr-2.5 text-xs hover:bg-surface-muted focus-visible:outline-2 focus-visible:outline-offset-2"
                      >
                        {s.logo}
                        <span className="font-medium">{s.name}</span>
                        {s.count > 0 ? (
                          <span className="tabular-nums text-text-muted">{s.count}</span>
                        ) : null}
                      </a>
                    </li>
                  ))}
                </ul>
              ))}
            </div>
            <style>{`
              @keyframes news-marquee-up { from { transform: translateY(0); } to { transform: translateY(-50%); } }
              .news-marquee-track { animation: news-marquee-up var(--marquee-duration) linear infinite; }
              .news-marquee:hover .news-marquee-track,
              .news-marquee:focus-within .news-marquee-track { animation-play-state: paused; }
              @media (prefers-reduced-motion: reduce) {
                .news-marquee-track { animation: none; }
                .news-marquee { mask-image: none !important; -webkit-mask-image: none !important; }
              }
            `}</style>
          </div>
        </footer>
      ) : null}
    </section>
  );
}

/**
 * Search in the titles and summaries. The words go to the URL (`?q=`) a moment after typing
 * stops, so each key does not start a request; Escape or ✕ clears the search.
 */
function ArticleSearch({
  value,
  onSearch,
  label,
  clearLabel,
}: {
  value: string | null;
  onSearch: (value: string | null) => void;
  label: string;
  clearLabel: string;
}) {
  const [text, setText] = useState(value ?? '');
  // The URL changed elsewhere (Clear filters, back button): the field follows it.
  useEffect(() => setText(value ?? ''), [value]);
  useEffect(() => {
    const next = text.trim() || null;
    if (next === value) return;
    const timer = setTimeout(() => onSearch(next), 350);
    return () => clearTimeout(timer);
    // only when the text changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text]);
  return (
    <div className="relative w-full sm:w-72">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute left-3.5 top-1/2 flex -translate-y-1/2 text-text-muted"
      >
        <SearchIcon />
      </span>
      <input
        type="search"
        aria-label={label}
        placeholder={label}
        value={text}
        maxLength={100}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={(event) => {
          if (event.key === 'Escape') setText('');
        }}
        className="mt-ease h-11 w-full rounded-control border-[1.5px] border-border bg-surface pl-10 pr-10 text-base text-text shadow-[0_1px_2px_rgba(0,0,0,0.04)] placeholder:text-text-muted hover:border-border-strong focus:border-brand focus:outline-none sm:text-sm [&::-webkit-search-cancel-button]:hidden"
      />
      {text ? (
        <button
          type="button"
          aria-label={clearLabel}
          title={clearLabel}
          onClick={() => setText('')}
          className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-full text-text-muted hover:bg-surface-muted hover:text-text focus-visible:outline-2"
        >
          <svg
            width="14"
            height="14"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2.5"
            strokeLinecap="round"
            aria-hidden="true"
          >
            <path d="M6 6l12 12M18 6 6 18" />
          </svg>
        </button>
      ) : null}
    </div>
  );
}

function ArticleCard({
  item,
  locale,
  t,
  categoryName,
  view,
}: {
  view: View;
  item: NewsItem;
  locale: string;
  t: (key: NewsKey, values?: Record<string, string>) => string;
  categoryName: (value: Category) => string;
}) {
  const category = isCategory(item.category) ? item.category : null;
  const style = category ? CATEGORY_STYLE[category] : null;
  const accent = style?.color ?? 'var(--color-brand)';
  return (
    <li
      className="group relative isolate flex flex-col overflow-hidden rounded-2xl border border-border bg-surface p-4 shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-[transform,box-shadow,border-color] duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_40px_-18px_rgba(0,0,0,0.45)] motion-reduce:transition-none motion-reduce:hover:translate-y-0"
      style={{ '--accent': accent } as CSSProperties}
    >
      {/* A soft glow in the topic's colour, stronger on hover. */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 -right-20 -z-10 size-64 rounded-full opacity-[0.14] blur-3xl transition-opacity duration-300 group-hover:opacity-30"
        style={{ backgroundColor: accent }}
      />
      <div className="flex min-w-0 items-center gap-3">
        <SourceLogo
          id={item.source_id}
          name={item.publisher ?? item.source_name}
          size={32}
          src={publisherLogo(item.publisher_url)}
        />
        <div className="min-w-0 text-xs leading-snug">
          <p className="truncate text-sm font-semibold">{item.publisher ?? item.source_name}</p>
          <p className="truncate text-text-muted">
            {item.published_at ? formatDate(item.published_at, locale) : t('dateUnknownShort')}
            {item.publisher ? ` · ${t('via', { name: item.source_name })}` : null}
          </p>
        </div>
      </div>
      <h2 className="mt-3 line-clamp-3 text-base font-bold leading-snug tracking-tight">
        <a
          href={item.url}
          target="_blank"
          rel="noopener noreferrer nofollow"
          className="after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-2 focus-visible:outline-offset-2"
        >
          {item.title}
        </a>
      </h2>
      {item.summary ? (
        <p className="mt-1.5 line-clamp-2 text-sm leading-relaxed text-text-muted">
          {item.summary}
        </p>
      ) : null}
      <div className="mt-auto flex items-center justify-between gap-2 pt-3">
        {category && style ? (
          <span
            className="inline-flex items-center gap-1.5 rounded-full py-1 pr-3 pl-1.5 text-xs font-semibold"
            style={{ backgroundColor: style.color, color: style.ink }}
          >
            <span
              aria-hidden="true"
              className="inline-flex size-4 items-center justify-center [&_svg]:size-3.5"
            >
              {style.icon}
            </span>
            {categoryName(category)}
          </span>
        ) : (
          <span />
        )}
        <span className="inline-flex items-center gap-2 text-sm font-medium text-text-muted transition-colors group-hover:text-text">
          {t('read')}
          <span
            aria-hidden="true"
            className="inline-flex size-7 items-center justify-center rounded-full border border-border transition-[transform,background-color,color,border-color] duration-200 group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:border-transparent group-hover:bg-[var(--accent)] group-hover:text-white"
          >
            ↗
          </span>
        </span>
      </div>
    </li>
  );
}
