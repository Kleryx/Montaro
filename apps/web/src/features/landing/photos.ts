/**
 * Photos of the landing page, all from Wikimedia Commons under a free licence (#653). Each one is
 * shown with its author, licence and a link to its file page, as the licence requires. The files
 * are copies of the Commons thumbnails in `public/landing/` (to move to the media bucket in R2,
 * #751: only `src` changes, and the bucket's origin is already allowed in `next.config.ts`). The
 * CSP allows images only from our own origin, and visitors' browsers do not call Wikimedia.
 */
export interface Photo {
  /** Key of the mountain's name in `landing.json` (`photos.<key>`). */
  key: 'ceahlau' | 'piatraCraiului' | 'retezat' | 'bucegi';
  /** The area searched when the name is clicked. */
  query: string;
  src: string;
  width: number;
  height: number;
  author: string;
  license: string;
  licenseUrl: string;
  page: string;
  /** Average colour, shown blurred while the photo loads. */
  color: string;
}

export const HERO: Photo = {
  key: 'ceahlau',
  query: 'Ceahlău',
  src: '/landing/ceahlau-toaca.jpg',
  width: 1600,
  height: 1067,
  author: 'xulescu_g',
  license: 'CC BY-SA 2.0',
  licenseUrl: 'https://creativecommons.org/licenses/by-sa/2.0',
  page: 'https://commons.wikimedia.org/wiki/File:V%C3%A2rful_Toaca_(Toaca_peak),_Ceahl%C4%83u_mountains,_Romania_(52290098053).jpg',
  color: '#6e8276',
};

export const GALLERY: Photo[] = [
  {
    key: 'piatraCraiului',
    query: 'Piatra Craiului',
    src: '/landing/piatra-craiului.jpg',
    width: 960,
    height: 418,
    author: 'Xulescu g',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    page: 'https://commons.wikimedia.org/wiki/File:On_the_Piatra_Craiului_ridge_5.jpg',
    color: '#72879a',
  },
  {
    key: 'retezat',
    query: 'Retezat',
    src: '/landing/retezat.jpg',
    width: 960,
    height: 720,
    author: 'Gugalcrom123',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    page: 'https://commons.wikimedia.org/wiki/File:Muntii_Retezat_03.jpg',
    color: '#7d8865',
  },
  {
    key: 'bucegi',
    query: 'Bucegi',
    src: '/landing/bucegi-omu.jpg',
    width: 960,
    height: 639,
    author: 'Andrei Stroe',
    license: 'CC BY-SA 4.0',
    licenseUrl: 'https://creativecommons.org/licenses/by-sa/4.0',
    page: 'https://commons.wikimedia.org/wiki/File:RO_PH_Omu_from_Bucura.jpg',
    color: '#919594',
  },
];

/** The photos of the hero carousel (#660), the hero photo first. */
export const SLIDES: Photo[] = [HERO, ...GALLERY];

/** A screenshot of Montaro itself, for the feature blocks (#660). */
export interface Screenshot {
  src: string;
  width: number;
  height: number;
  /** Average colour, shown blurred while the screenshot loads. */
  color: string;
}

/** A tiny blurred placeholder for `next/image`: one flat colour, as an SVG data URL. */
export function blurOf(color: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1 1'><rect width='1' height='1' fill='${color}'/></svg>`;
  return `data:image/svg+xml;base64,${btoa(svg)}`;
}

export const SCREENSHOTS = {
  planner: { src: '/landing/montaro-planificator.jpg', width: 1200, height: 900, color: '#e6e7e2' },
  times: { src: '/landing/montaro-timpi-traseu.jpg', width: 1200, height: 900, color: '#d4d7cd' },
  offline: { src: '/landing/montaro-harta.jpg', width: 1200, height: 900, color: '#cfd3c8' },
} satisfies Record<string, Screenshot>;
