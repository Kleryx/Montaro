/** Texts of the news page (#1032), in both languages. */
export const NEWS_MESSAGES = {
  ro: {
    title: 'Știri din munți',
    intro:
      'Ultimele știri despre munții din România: intervenții Salvamont, condiții și evenimente, adunate din surse publice.',
    disclaimer:
      'Știrile vin din surse externe, nu sunt scrise de Muntaro și nu sunt garantate. Verifică întotdeauna informația la sursă și la Salvamont (112) înainte de o tură. Un click te duce la articolul original.',
    sourcesLabel: 'Surse',
    allSources: 'Toate sursele',
    filterLabel: 'Filtrează după sursă',
    source: 'Sursă: {name}',
    date: 'Data: {date}',
    dateUnknown: 'Data: necunoscută',
    read: 'Citește la sursă',
    loadMore: 'Mai multe știri',
    loadingMore: 'Se încarcă...',
    loading: 'Se încarcă știrile...',
    empty: 'Nu avem încă nicio știre din sursele configurate. Revino mai târziu.',
    error: 'Nu am putut încărca știrile.',
    retry: 'Încearcă din nou',
  },
  en: {
    title: 'Mountain news',
    intro:
      'The latest news about the mountains of Romania: Salvamont interventions, conditions and events, gathered from public sources.',
    disclaimer:
      'News comes from external sources, is not written by Muntaro and is not guaranteed. Always check the information at the source and with Salvamont (112) before a hike. A click takes you to the original article.',
    sourcesLabel: 'Sources',
    allSources: 'All sources',
    filterLabel: 'Filter by source',
    source: 'Source: {name}',
    date: 'Date: {date}',
    dateUnknown: 'Date: unknown',
    read: 'Read at the source',
    loadMore: 'More news',
    loadingMore: 'Loading...',
    loading: 'Loading news...',
    empty: 'There is no news yet from the configured sources. Check back later.',
    error: 'We could not load the news.',
    retry: 'Try again',
  },
} as const;

export type NewsKey = keyof (typeof NEWS_MESSAGES)['ro'];

export function newsText(
  locale: string,
  key: NewsKey,
  values: Record<string, string> = {},
): string {
  const table = locale === 'en' ? NEWS_MESSAGES.en : NEWS_MESSAGES.ro;
  return Object.entries(values).reduce(
    (text, [name, value]) => text.replaceAll(`{${name}}`, value),
    table[key] as string,
  );
}
