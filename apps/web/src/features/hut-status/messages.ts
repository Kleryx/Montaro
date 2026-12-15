/** Texts added by #1042 (hut claims and indicative prices), in both languages. */
export const HUT_CLAIM_MESSAGES = {
  ro: {
    claimTitle: 'Administrezi această cabană?',
    claimBody:
      'Poți cere controlul paginii cu o dovadă. După ce un administrator aprobă cererea, îți poți actualiza singur programul, starea, contactul și prețurile orientative.',
    claimLink: 'Cere controlul paginii',
    prices: 'Prețuri orientative',
    pricesByKeeper: 'Puse de cabană, orientative și negarantate. Sună la cabană înainte de a pleca.',
    formPricesRo: 'Prețuri orientative, în română',
    formPricesEn: 'Prețuri orientative, în engleză',
    keeperBadge: 'Informații puse de cabană',
    keeperUpdated: 'Ultima actualizare de la cabană: {date}.',
  },
  en: {
    claimTitle: 'Do you run this hut?',
    claimBody:
      'You can ask to take control of this page with proof. Once an administrator approves the request, you can update the schedule, status, contact and indicative prices yourself.',
    claimLink: 'Ask to control this page',
    prices: 'Indicative prices',
    pricesByKeeper: 'Given by the hut, indicative and not guaranteed. Call the hut before you set out.',
    formPricesRo: 'Indicative prices, in Romanian',
    formPricesEn: 'Indicative prices, in English',
    keeperBadge: 'Information given by the hut',
    keeperUpdated: 'Last updated by the hut: {date}.',
  },
} as const;

export type HutClaimKey = keyof (typeof HUT_CLAIM_MESSAGES)['ro'];

export function hutClaimText(
  locale: string,
  key: HutClaimKey,
  values?: Record<string, string>,
): string {
  const dict = locale === 'en' ? HUT_CLAIM_MESSAGES.en : HUT_CLAIM_MESSAGES.ro;
  let text: string = dict[key];
  for (const [name, value] of Object.entries(values ?? {})) {
    text = text.replace(`{${name}}`, value);
  }
  return text;
}
