import type { NextConfig } from 'next';
import createNextIntlPlugin from 'next-intl/plugin';

const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');

// Pe Vercel, `MONTARO_API_ORIGIN` (de ex. https://montaro-api.onrender.com) trimite `/api/*`
// spre API prin același domeniu, ca să meargă cookie-urile de sesiune, CSRF-ul și preview-urile.
const apiOrigin = process.env.MONTARO_API_ORIGIN?.replace(/\/+$/, '');

const nextConfig: NextConfig = {
  reactStrictMode: true,
  ...(apiOrigin && {
    // Clientul cheamă API-ul relativ (`/api/v1/...`), pe același domeniu cu pagina.
    env: { NEXT_PUBLIC_API_URL: '' },
    async rewrites() {
      return [{ source: '/api/:path*', destination: `${apiOrigin}/api/:path*` }];
    },
  }),
};

export default withNextIntl(nextConfig);
