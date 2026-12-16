import '../globals.css';

import { THEME_COOKIE } from '@montaro/tokens';
import type { Metadata } from 'next';
import { Quicksand } from 'next/font/google';
import { cookies } from 'next/headers';
import { notFound } from 'next/navigation';
import { hasLocale, NextIntlClientProvider } from 'next-intl';
import { getMessages, setRequestLocale } from 'next-intl/server';
import type { ReactNode } from 'react';

import { AppHeader } from '@/components/AppHeader';
import { BackToTop } from '@/components/BackToTop';
import { BottomNav } from '@/components/BottomNav';
import { Footer } from '@/components/Footer';
import { HiddenOnExplore } from '@/components/HiddenOnExplore';
import { OfflineBanner } from '@/components/OfflineBanner';
import { Providers } from '@/components/Providers';
import { TitleTooltips } from '@/components/TitleTooltips';
import { FeedbackButton } from '@/features/feedback-notes/FeedbackButton';
import { routing } from '@/i18n/routing';
import { parseTheme, THEME_BOOT_SCRIPT } from '@/components/theme';

// Quicksand (SIL Open Font License 1.1), served from our own domain by next/font; variable in weight.
// latin-ext has the Romanian ș and ț.
const quicksand = Quicksand({
  subsets: ['latin', 'latin-ext'],
  variable: '--font-quicksand',
  display: 'swap',
});

export const metadata: Metadata = { title: 'Muntaro' };

export function generateStaticParams() {
  return routing.locales.map((locale) => ({ locale }));
}

export default async function LocaleLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await params;
  if (!hasLocale(routing.locales, locale)) notFound();
  setRequestLocale(locale);
  const messages = await getMessages();
  // The theme is applied on the server from the cookie, so the first paint already has it. Without
  // a saved light/dark choice the page renders `system` (CSS follows the device) and the script
  // in `<head>` saves the device's theme before paint (#1290).
  const theme = parseTheme((await cookies()).get(THEME_COOKIE)?.value);
  return (
    <html lang={locale} data-theme={theme} className={quicksand.variable} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      {/* A column at least as tall as the screen: `main` takes the free space, so on short pages
          the footer stays at the bottom; long pages grow as before (#721). */}
      <body className="flex min-h-dvh flex-col">
        <NextIntlClientProvider locale={locale} messages={messages}>
          <Providers>
            <TitleTooltips />
            <AppHeader theme={theme} />
            <OfflineBanner />
            <main
              id="continut"
              tabIndex={-1}
              className="mx-auto w-full max-w-[1440px] flex-1 px-4 pt-6 pb-8"
            >
              {children}
            </main>
            <HiddenOnExplore>
              <Footer />
            </HiddenOnExplore>
            <BottomNav />
            <FeedbackButton />
            <HiddenOnExplore>
              <BackToTop />
            </HiddenOnExplore>
          </Providers>
        </NextIntlClientProvider>
      </body>
    </html>
  );
}
