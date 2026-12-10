/** Version of the Terms and Privacy Policy shown to the user at registration (see #42). */
export const TERMS_VERSION = '2';

export const PASSWORD_MIN = 10;
export const PASSWORD_MAX = 128;
export const NAME_MIN = 2;
export const NAME_MAX = 50;

/** Seconds before "Resend" becomes active on the check-your-email screen. */
export const RESEND_DELAY_SECONDS = 60;

/** Roles that open the admin area (the API decides what they may actually do). */
export const ADMIN_ROLES: readonly string[] = ['admin', 'moderator'];
