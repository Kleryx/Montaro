import { ApiError } from '@/lib/api';

export interface AuthErrorMessage {
  /** Key under `auth.errors`. */
  key: string;
  values?: Record<string, string | number>;
  /** Show the "Resend the e-mail" action next to the message. */
  offerResend?: boolean;
}

const DEFAULT_RETRY_MINUTES = 15;

/** Maps an API failure to the message shown on the form; unknown codes fall back to `generic`. */
export function describeAuthError(
  error: unknown,
  formatDate: (iso: string) => string,
): AuthErrorMessage {
  if (!(error instanceof ApiError)) return { key: 'generic' };
  switch (error.code) {
    case 'invalid_credentials':
      return { key: 'invalid_credentials' };
    case 'email_not_verified':
      return { key: 'email_not_verified', offerResend: true };
    case 'rate_limited': {
      const seconds = Number(error.details['retry_after']);
      const n =
        Number.isFinite(seconds) && seconds > 0 ? Math.ceil(seconds / 60) : DEFAULT_RETRY_MINUTES;
      return { key: 'rate_limited', values: { n } };
    }
    case 'account_banned': {
      const until = error.details['until'];
      return typeof until === 'string'
        ? { key: 'account_banned', values: { date: formatDate(until) } }
        : { key: 'account_banned_unknown' };
    }
    case 'invalid_token':
      return { key: 'invalid_token' };
    case 'token_expired':
      return { key: 'token_expired' };
    case 'weak_password':
      return { key: 'weak_password' };
    case 'network_error':
      return { key: 'network_error' };
    case 'csrf_failed':
      return { key: 'csrf_failed' };
    default:
      return { key: 'generic' };
  }
}
