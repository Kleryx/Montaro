/** Texts of the Blogs page (#1240, from the news page of #1032), in both languages. */
export const NEWS_MESSAGES = {
  ro: {
    title: 'Bloguri',
    intro:
      'Articole despre munții din România scrise de alții: ghizi, Salvamont, bloguri de munte și știri, adunate din surse publice.',
    disclaimer:
      'Articolele vin din surse externe, nu sunt scrise de Muntaro și nu sunt garantate. Afișăm doar titlul, sursa, data și un rezumat scurt; articolul complet e la sursă. Verifică întotdeauna informația la sursă și la Salvamont (112) înainte de o tură.',
    sourcesLabel: 'Surse',
    allSources: 'Toate sursele',
    filterLabel: 'Filtrează după sursă',
    typeLabel: 'Filtrează după tip',
    allTypes: 'Toate tipurile',
    type_news: 'Știri',
    type_salvamont: 'Salvamont',
    type_guide: 'Ghizi',
    type_blog: 'Bloguri de munte',
    typeTag: 'Tip: {type}',
    source: 'Sursă: {name}',
    date: 'Data: {date}',
    dateUnknown: 'Data: necunoscută',
    read: 'Citește la sursă',
    loadMore: 'Mai multe articole',
    loadingMore: 'Se încarcă...',
    loading: 'Se încarcă articolele...',
    empty: 'Nu avem încă niciun articol din sursele configurate. Revino mai târziu.',
    error: 'Nu am putut încărca articolele.',
    retry: 'Încearcă din nou',
    showingSource: 'Doar articolele de la {name}.',
    showingType: '{type}: articole din {count} surse.',
    clearFilters: 'Șterge filtrele',
    emptyFiltered: 'Nu avem articole pentru filtrele alese.',
    dateUnknownShort: 'dată necunoscută',
  },
  en: {
    title: 'Blogs',
    intro:
      'Articles about the mountains of Romania written by others: guides, Salvamont, mountain blogs and news, gathered from public sources.',
    disclaimer:
      'Articles come from external sources, are not written by Muntaro and are not guaranteed. We show only the title, source, date and a short summary; the full article is at the source. Always check the information at the source and with Salvamont (112) before a hike.',
    sourcesLabel: 'Sources',
    allSources: 'All sources',
    filterLabel: 'Filter by source',
    typeLabel: 'Filter by type',
    allTypes: 'All types',
    type_news: 'News',
    type_salvamont: 'Salvamont',
    type_guide: 'Guides',
    type_blog: 'Mountain blogs',
    typeTag: 'Type: {type}',
    source: 'Source: {name}',
    date: 'Date: {date}',
    dateUnknown: 'Date: unknown',
    read: 'Read at the source',
    loadMore: 'More articles',
    loadingMore: 'Loading...',
    loading: 'Loading articles...',
    empty: 'There are no articles yet from the configured sources. Check back later.',
    error: 'We could not load the articles.',
    retry: 'Try again',
    showingSource: 'Only the articles from {name}.',
    showingType: '{type}: articles from {count} sources.',
    clearFilters: 'Clear filters',
    emptyFiltered: 'There are no articles for the chosen filters.',
    dateUnknownShort: 'date unknown',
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
