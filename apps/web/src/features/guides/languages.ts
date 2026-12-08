import { useTranslations } from 'next-intl';

import { GUIDE_LANGUAGES } from './api';

type Known = (typeof GUIDE_LANGUAGES)[number];

const isKnown = (code: string): code is Known =>
  (GUIDE_LANGUAGES as readonly string[]).includes(code);

/** Language codes as names in the page language; an unknown code is shown as is. */
export function useLanguageNames() {
  const t = useTranslations('guides');
  return (codes: string[]) =>
    codes.length
      ? codes.map((code) => (isKnown(code) ? t(`languages.${code}`) : code)).join(', ')
      : t('unknown');
}
