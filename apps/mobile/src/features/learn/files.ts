// The guides of „Învață”, read from the same markdown files as the web (#1483); see md-transformer.js.
/* eslint-disable @typescript-eslint/no-require-imports */

export const GUIDE_FILES: Record<string, { ro: string; en: string }> = {
  'primul-traseu': {
    ro: require('../../../../../content/ghiduri/primul-traseu.ro.md') as string,
    en: require('../../../../../content/ghiduri/primul-traseu.en.md') as string,
  },
  'pregatirea-turei': {
    ro: require('../../../../../content/ghiduri/pregatirea-turei.ro.md') as string,
    en: require('../../../../../content/ghiduri/pregatirea-turei.en.md') as string,
  },
  'marcaje': {
    ro: require('../../../../../content/ghiduri/marcaje.ro.md') as string,
    en: require('../../../../../content/ghiduri/marcaje.en.md') as string,
  },
  'echipament-pe-anotimpuri': {
    ro: require('../../../../../content/ghiduri/echipament-pe-anotimpuri.ro.md') as string,
    en: require('../../../../../content/ghiduri/echipament-pe-anotimpuri.en.md') as string,
  },
  'orientare-de-baza': {
    ro: require('../../../../../content/ghiduri/orientare-de-baza.ro.md') as string,
    en: require('../../../../../content/ghiduri/orientare-de-baza.en.md') as string,
  },
  'vremea-la-munte': {
    ro: require('../../../../../content/ghiduri/vremea-la-munte.ro.md') as string,
    en: require('../../../../../content/ghiduri/vremea-la-munte.en.md') as string,
  },
  'ursi-si-caini': {
    ro: require('../../../../../content/ghiduri/ursi-si-caini.ro.md') as string,
    en: require('../../../../../content/ghiduri/ursi-si-caini.en.md') as string,
  },
  'apa-la-munte': {
    ro: require('../../../../../content/ghiduri/apa-la-munte.ro.md') as string,
    en: require('../../../../../content/ghiduri/apa-la-munte.en.md') as string,
  },
  'cabane-si-refugii': {
    ro: require('../../../../../content/ghiduri/cabane-si-refugii.ro.md') as string,
    en: require('../../../../../content/ghiduri/cabane-si-refugii.en.md') as string,
  },
  'leave-no-trace': {
    ro: require('../../../../../content/ghiduri/leave-no-trace.ro.md') as string,
    en: require('../../../../../content/ghiduri/leave-no-trace.en.md') as string,
  },
  'drumetii-cu-copii': {
    ro: require('../../../../../content/ghiduri/drumetii-cu-copii.ro.md') as string,
    en: require('../../../../../content/ghiduri/drumetii-cu-copii.en.md') as string,
  },
  'urgente-si-112': {
    ro: require('../../../../../content/ghiduri/urgente-si-112.ro.md') as string,
    en: require('../../../../../content/ghiduri/urgente-si-112.en.md') as string,
  },
  'glosar': {
    ro: require('../../../../../content/ghiduri/glosar.ro.md') as string,
    en: require('../../../../../content/ghiduri/glosar.en.md') as string,
  },
};
