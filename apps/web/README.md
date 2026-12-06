# @montaro/web

Aplicația web Montaro: Next.js 16 (App Router), React 19, TypeScript strict, Tailwind CSS 4, next-intl, TanStack Query, Zod.

```sh
pnpm --filter @montaro/web dev       # http://localhost:3000
pnpm --filter @montaro/web test      # Vitest + Testing Library + MSW
pnpm --filter @montaro/web test:e2e  # Playwright (build + start)
```

## Convenții

- Rute în `src/app/[locale]/<ruta>/`. Limbile: `ro` (implicită, fără prefix) și `en` (`/en/...`).
- Fiecare funcție are folderul ei, `src/features/<f>/`, cu:
  - `components/` – componentele funcției;
  - `api.ts` – schemele Zod și funcțiile de fetch (prin `apiFetch` din `src/lib/api.ts`);
  - `hooks.ts` – hook-uri TanStack Query, cu chei `['<f>', ...]`;
  - `store.ts` – starea locală Zustand, dacă e nevoie;
  - `__tests__/` – testele.
- Textele vin din `packages/i18n/locales/{ro,en}/<namespace>.json`, câte un namespace pe funcție; toate fișierele sunt încărcate automat.
- Orice răspuns API e validat cu Zod. Erorile devin `ApiError` (`code`, `status`, `message`, `details`).
- „Sloturile” (de exemplu `src/features/auth/UserMenu.tsx`) sunt componente create aici și implementate de alte issues: nu le muta și nu le redenumi.
- Testele E2E simulează API-ul cu `page.route` și fixture-uri JSON din `e2e/fixtures/<feature>/`.

