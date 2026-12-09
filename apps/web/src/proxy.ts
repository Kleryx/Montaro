import { type NextRequest, NextResponse } from 'next/server';
import createMiddleware from 'next-intl/middleware';

import { routing } from './i18n/routing';

const intl = createMiddleware(routing);

/** `/`, or `/<locale>` with an optional trailing slash: the landing page. */
const ROOT = new RegExp(`^/(?:(${routing.locales.join('|')})/?)?$`);

// Next.js 16 calls the request middleware "proxy".
export default function proxy(request: NextRequest) {
  // Explore was at `/` until #636. An old link with map parameters (`/?bbox=…`, `/?area_id=…`)
  // goes to `/explore` with the same query; the browser keeps the `#map=…` hash across the
  // redirect. Campaign parameters (`utm_*`) alone stay on the landing page.
  const { pathname, searchParams } = request.nextUrl;
  const root = ROOT.exec(pathname);
  if (root && [...searchParams.keys()].some((key) => !key.startsWith('utm_'))) {
    const url = request.nextUrl.clone();
    url.pathname = root[1] ? `/${root[1]}/explore` : '/explore';
    return NextResponse.redirect(url, 308);
  }
  return intl(request);
}

export const config = {
  matcher: ['/((?!api|_next|_vercel|.*\\..*).*)'],
};
