import type { Locale } from '@/i18n/routing';

/**
 * Texts of the trail and massif pages (#1035): the introduction, the frequently asked questions and
 * the page chrome. Like `messages.ts`, they live in the `seo` feature because `packages/i18n` is
 * outside the files this issue may change. Every sentence is built only from known values; a value
 * that is unknown is never mentioned.
 */
export interface PageMessages {
  /** "{name} is a trail of 9.8 km, ..." from the already formatted known parts. */
  trailIntro: (name: string, parts: string[]) => string;
  introLength: (length: string) => string;
  introAscent: (ascent: string) => string;
  introDuration: (duration: string) => string;
  introMaxEle: (ele: string) => string;
  faqHeading: string;
  faqDuration: (name: string) => string;
  faqDurationAnswer: (duration: string, reverse: string | null) => string;
  faqDifficulty: (name: string) => string;
  faqDifficultyAnswer: (effort: number | null, sac: string | null) => string;
  faqStart: (name: string) => string;
  faqStartAnswer: (from: string) => string;
  faqGpx: (name: string) => string;
  faqGpxAnswer: string;
  faqMassif: (name: string) => string;
  faqMassifAnswer: (massifs: string) => string;
  /** Reminder that no trail is declared safe; part of every difficulty answer. */
  conditionsNote: string;
  trailSeoHeading: string;
  /** Breadcrumb names. */
  breadcrumbHome: string;
  breadcrumbTrails: string;
  breadcrumbMassifs: string;
  // Massif page
  massifTitle: (name: string, count: number | null) => string;
  massifIntro: (name: string, parts: string[]) => string;
  massifIntroCount: (count: number) => string;
  massifIntroMaxEle: (ele: string) => string;
  massifIntroHuts: (count: number) => string;
  massifDescriptionFallback: (name: string) => string;
  massifTrailsHeading: string;
  massifNoTrails: string;
  massifHutsHeading: string;
  massifPhotosHeading: string;
  massifMapLabel: string;
  massifMapUnavailable: string;
  columnLength: string;
  columnAscent: string;
  columnDuration: string;
  columnDifficulty: string;
  unknown: string;
  effortOf: (effort: number) => string;
  hutElevation: (ele: string) => string;
  unnamedHut: string;
  faqMassifTrails: (name: string) => string;
  faqMassifTrailsAnswer: (count: number) => string;
  faqMassifLongest: (name: string) => string;
  faqMassifLongestAnswer: (trail: string, length: string) => string;
  faqMassifHighest: (name: string) => string;
  faqMassifHighestAnswer: (ele: string) => string;
  faqMassifHuts: (name: string) => string;
  faqMassifHutsAnswer: (huts: string) => string;
  massifNote: string;
  osmAttribution: string;
  photoAlt: (trail: string) => string;
  massifPageNotFound: string;
  massifUnavailable: string;
  backToTrails: string;
  hutCategory: Record<string, string>;
  joiner: (items: string[]) => string;
}

const hutCategoryRo = { alpine_hut: 'Cabană', wilderness_hut: 'Refugiu' };
const hutCategoryEn = { alpine_hut: 'Mountain hut', wilderness_hut: 'Wilderness hut' };

export const PAGE_MESSAGES: Record<Locale, PageMessages> = {
  ro: {
    trailIntro: (name, parts) => `${name} este un traseu cu ${parts.join(', ')}.`,
    introLength: (length) => `lungimea de ${length}`,
    introAscent: (ascent) => `${ascent} urcare`,
    introDuration: (duration) => `durata estimată de ${duration}`,
    introMaxEle: (ele) => `altitudinea maximă de ${ele}`,
    faqHeading: 'Întrebări frecvente',
    faqDuration: (name) => `Cât durează traseul ${name}?`,
    faqDurationAnswer: (duration, reverse) =>
      reverse
        ? `Durata estimată este ${duration} la dus și ${reverse} la întors. Ritmul fiecăruia, vremea și pauzele o schimbă.`
        : `Durata estimată este ${duration}. Ritmul fiecăruia, vremea și pauzele o schimbă.`,
    faqDifficulty: (name) => `Cât de greu este traseul ${name}?`,
    faqDifficultyAnswer: (effort, sac) =>
      [
        effort === null ? null : `Nivelul de efort este ${effort} din 4.`,
        sac === null ? null : `Cea mai grea porțiune are gradul ${sac} pe scara SAC.`,
        'Verifică vremea și condițiile înainte de plecare: niciun traseu nu este sigur în sine.',
      ]
        .filter((part): part is string => part !== null)
        .join(' '),
    faqStart: (name) => `De unde pornește traseul ${name}?`,
    faqStartAnswer: (from) => `Traseul pornește din ${from}.`,
    faqGpx: (name) => `Pot descărca traseul ${name} în format GPX?`,
    faqGpxAnswer:
      'Da, pe pagina traseului găsești butonul de descărcare a fișierului GPX, pe care îl poți deschide în aplicația de navigație sau în ceasul tău.',
    faqMassif: (name) => `În ce masiv se află traseul ${name}?`,
    faqMassifAnswer: (massifs) => `Traseul trece prin ${massifs}.`,
    conditionsNote:
      'Verifică vremea și condițiile înainte de plecare: niciun traseu nu este sigur în sine.',
    trailSeoHeading: 'Despre traseu',
    breadcrumbHome: 'Muntaro',
    breadcrumbTrails: 'Trasee',
    breadcrumbMassifs: 'Masive',
    massifTitle: (name, count) =>
      count === null ? `${name} – trasee și cabane` : `${name} – ${count} trasee și cabane`,
    massifIntro: (name, parts) => `În ${name} Muntaro are ${parts.join(', ')}.`,
    massifIntroCount: (count) => `${count} ${count === 1 ? 'traseu' : 'trasee'} de drumeție`,
    massifIntroMaxEle: (ele) => `altitudine maximă de ${ele} pe aceste trasee`,
    massifIntroHuts: (count) => `${count} ${count === 1 ? 'cabană sau refugiu' : 'cabane și refugii'} pe hartă`,
    massifDescriptionFallback: (name) => `Traseele și cabanele din ${name} pe Muntaro.`,
    massifTrailsHeading: 'Trasee',
    massifNoTrails: 'Nu avem încă trasee pentru acest masiv.',
    massifHutsHeading: 'Cabane și refugii',
    massifPhotosHeading: 'Poze din zonă',
    massifMapLabel: 'Harta masivului',
    massifMapUnavailable: 'Harta nu poate fi afișată fără JavaScript.',
    columnLength: 'Lungime',
    columnAscent: 'Urcare',
    columnDuration: 'Durată',
    columnDifficulty: 'Dificultate',
    unknown: 'necunoscut',
    effortOf: (effort) => `efort ${effort} din 4`,
    hutElevation: (ele) => `${ele} altitudine`,
    unnamedHut: 'Fără nume',
    faqMassifTrails: (name) => `Câte trasee are masivul ${name}?`,
    faqMassifTrailsAnswer: (count) =>
      `Muntaro are ${count} ${count === 1 ? 'traseu' : 'trasee'} de drumeție în acest masiv, după datele OpenStreetMap. Lista poate fi incompletă.`,
    faqMassifLongest: (name) => `Care este cel mai lung traseu din ${name}?`,
    faqMassifLongestAnswer: (trail, length) =>
      `Cel mai lung traseu din datele noastre este ${trail}, cu ${length}.`,
    faqMassifHighest: (name) => `Cât de sus ajung traseele din ${name}?`,
    faqMassifHighestAnswer: (ele) =>
      `Cel mai înalt punct atins de traseele din datele noastre are ${ele}.`,
    faqMassifHuts: (name) => `Ce cabane sunt în ${name}?`,
    faqMassifHutsAnswer: (huts) =>
      `În datele noastre sunt: ${huts}. Programul și disponibilitatea nu sunt garantate; verifică înainte de plecare.`,
    massifNote:
      'Datele vin din OpenStreetMap și pot fi incomplete. Niciun traseu nu este declarat sigur: verifică vremea și condițiile înainte de plecare.',
    osmAttribution: '© contribuitorii OpenStreetMap (ODbL)',
    photoAlt: (trail) => `Poză de pe traseul ${trail}`,
    massifPageNotFound: 'Masivul nu a fost găsit.',
    massifUnavailable: 'Masivul nu poate fi încărcat acum. Încearcă din nou mai târziu.',
    backToTrails: 'Înapoi la trasee',
    hutCategory: hutCategoryRo,
    joiner: (items) =>
      items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} și ${items[items.length - 1]}`,
  },
  en: {
    trailIntro: (name, parts) => `${name} is a trail with ${parts.join(', ')}.`,
    introLength: (length) => `a length of ${length}`,
    introAscent: (ascent) => `${ascent} of ascent`,
    introDuration: (duration) => `an estimated duration of ${duration}`,
    introMaxEle: (ele) => `a highest point of ${ele}`,
    faqHeading: 'Frequently asked questions',
    faqDuration: (name) => `How long does the ${name} trail take?`,
    faqDurationAnswer: (duration, reverse) =>
      reverse
        ? `The estimated duration is ${duration} one way and ${reverse} the other way. Your own pace, the weather and breaks change it.`
        : `The estimated duration is ${duration}. Your own pace, the weather and breaks change it.`,
    faqDifficulty: (name) => `How hard is the ${name} trail?`,
    faqDifficultyAnswer: (effort, sac) =>
      [
        effort === null ? null : `The effort level is ${effort} out of 4.`,
        sac === null ? null : `The hardest section is rated ${sac} on the SAC scale.`,
        'Check the weather and conditions before you go: no trail is safe in itself.',
      ]
        .filter((part): part is string => part !== null)
        .join(' '),
    faqStart: (name) => `Where does the ${name} trail start?`,
    faqStartAnswer: (from) => `The trail starts at ${from}.`,
    faqGpx: (name) => `Can I download the ${name} trail as GPX?`,
    faqGpxAnswer:
      'Yes, the trail page has a button that downloads the GPX file, which you can open in your navigation app or on your watch.',
    faqMassif: (name) => `Which massif is the ${name} trail in?`,
    faqMassifAnswer: (massifs) => `The trail goes through ${massifs}.`,
    conditionsNote: 'Check the weather and conditions before you go: no trail is safe in itself.',
    trailSeoHeading: 'About the trail',
    breadcrumbHome: 'Muntaro',
    breadcrumbTrails: 'Trails',
    breadcrumbMassifs: 'Massifs',
    massifTitle: (name, count) =>
      count === null ? `${name} – trails and huts` : `${name} – ${count} trails and huts`,
    massifIntro: (name, parts) => `In ${name} Muntaro has ${parts.join(', ')}.`,
    massifIntroCount: (count) => `${count} hiking ${count === 1 ? 'trail' : 'trails'}`,
    massifIntroMaxEle: (ele) => `a highest point of ${ele} on these trails`,
    massifIntroHuts: (count) => `${count} ${count === 1 ? 'hut or shelter' : 'huts and shelters'} on the map`,
    massifDescriptionFallback: (name) => `Trails and huts in ${name} on Muntaro.`,
    massifTrailsHeading: 'Trails',
    massifNoTrails: 'We have no trails for this massif yet.',
    massifHutsHeading: 'Huts and shelters',
    massifPhotosHeading: 'Photos from the area',
    massifMapLabel: 'Map of the massif',
    massifMapUnavailable: 'The map cannot be shown without JavaScript.',
    columnLength: 'Length',
    columnAscent: 'Ascent',
    columnDuration: 'Duration',
    columnDifficulty: 'Difficulty',
    unknown: 'unknown',
    effortOf: (effort) => `effort ${effort} of 4`,
    hutElevation: (ele) => `${ele} elevation`,
    unnamedHut: 'Unnamed',
    faqMassifTrails: (name) => `How many trails does ${name} have?`,
    faqMassifTrailsAnswer: (count) =>
      `Muntaro has ${count} hiking ${count === 1 ? 'trail' : 'trails'} in this massif, from OpenStreetMap data. The list may be incomplete.`,
    faqMassifLongest: (name) => `What is the longest trail in ${name}?`,
    faqMassifLongestAnswer: (trail, length) =>
      `The longest trail in our data is ${trail}, at ${length}.`,
    faqMassifHighest: (name) => `How high do the trails in ${name} go?`,
    faqMassifHighestAnswer: (ele) =>
      `The highest point reached by the trails in our data is ${ele}.`,
    faqMassifHuts: (name) => `Which huts are in ${name}?`,
    faqMassifHutsAnswer: (huts) =>
      `Our data lists: ${huts}. Opening hours and availability are not guaranteed; check before you go.`,
    massifNote:
      'The data comes from OpenStreetMap and may be incomplete. No trail is declared safe: check the weather and conditions before you go.',
    osmAttribution: '© OpenStreetMap contributors (ODbL)',
    photoAlt: (trail) => `Photo from the ${trail} trail`,
    massifPageNotFound: 'The massif was not found.',
    massifUnavailable: 'The massif cannot be loaded right now. Try again later.',
    backToTrails: 'Back to trails',
    hutCategory: hutCategoryEn,
    joiner: (items) =>
      items.length < 2 ? (items[0] ?? '') : `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`,
  },
};
