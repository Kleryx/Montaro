/**
 * Photos of the landing page, all from Wikimedia Commons under a free licence (#653). Each one is
 * shown with its author, licence and a link to its file page, as the licence requires. The files
 * are copies of the Commons thumbnails in `public/landing/`: the CSP allows images only from our
 * own origin, and visitors' browsers do not call Wikimedia.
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
  },
];

/** The photos of the hero carousel (#660), the hero photo first. */
export const SLIDES: Photo[] = [HERO, ...GALLERY];

/** A screenshot of Montaro itself, for the feature blocks (#660). */
export interface Screenshot {
  src: string;
  width: number;
  height: number;
}

export const SCREENSHOTS = {
  planner: { src: '/landing/montaro-planificator.jpg', width: 1200, height: 900 },
  times: { src: '/landing/montaro-timpi-traseu.jpg', width: 1200, height: 900 },
  offline: { src: '/landing/montaro-harta.jpg', width: 1200, height: 900 },
} satisfies Record<string, Screenshot>;
