'use client';

import { useFormatter, useTranslations } from 'next-intl';

import { describeAuthError } from './errors';

/** Turns an API failure into the translated message and whether to offer "Resend". */
export function useAuthErrorMessage() {
  const t = useTranslations('auth');
  const format = useFormatter();
  return (error: unknown): { message: string; offerResend: boolean } => {
    const described = describeAuthError(error, (iso) =>
      format.dateTime(new Date(iso), { dateStyle: 'long' }),
    );
    return {
      message: t(`errors.${described.key}`, described.values),
      offerResend: described.offerResend ?? false,
    };
  };
}
