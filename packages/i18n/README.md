# @montaro/i18n

Traducerile Montaro (română implicit, engleză) și formatarea valorilor.

```sh
pnpm --filter @montaro/i18n check   # verifică traducerile
pnpm --filter @montaro/i18n test
```

## Reguli

- Fișierele sunt `locales/{ro,en}/<namespace>.json`, în format ICU. Numele fișierului e în kebab-case și e numele namespace-ului.
- Câte un namespace pe funcție (de exemplu `trail-page.json`). `common.json` și `errors.json` se schimbă doar în issues de fundație.
- `ro` și `en` au exact aceleași chei. Niciun text gol.
- Română: ș și ț cu virgulă, niciodată ş și ţ cu sedilă.
- Plurale ICU românești cu `one`, `few`, `other`: „1 traseu”, „2 trasee”, „20 de trasee”, „101 trasee”:
  `{count, plural, one {# traseu} few {# trasee} other {# de trasee}}`.
- Acordul marcajelor: „bandă roșie”, „cruce albastră”, „triunghi roșu”, „punct galben”.
- O valoare necunoscută se afișează „necunoscut” (`common.unknown`); formatorii întorc `null` pentru `null`.
- Erorile API se traduc după cod, din `errors.json`.

## Formatare (`src/format.ts`)

| Funcție | ro | en |
| --- | --- | --- |
| `formatDistance` | 850 m · 12,4 km · 123 km | 850 m · 12.4 km · 123 km |
| `formatElevation` | 2.505 m | 2,505 m |
| `formatDuration` | 45 min · 4 h 30 min (rotunjit la 5 minute) | la fel |
| `formatDate` | 6 decembrie 2026 | 6 December 2026 |
| `formatTime` | 16:42 | 16:42 |

## Glosar

| Română | English |
| --- | --- |
| traseu | trail |
| potecă | path |
| marcaj | marking |
| cabană | mountain hut |
| refugiu | shelter |
| șa | saddle |
| vârf | peak |
| urcare | ascent |
| coborâre | descent |
| diferență de nivel | elevation gain |
| durată estimată | estimated time |
| efort | effort |
| necunoscut | unknown |
