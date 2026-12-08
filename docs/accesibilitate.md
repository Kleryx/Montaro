# Accesibilitate: testare automată și manuală

Montaro trebuie să fie utilizabil cu tastatura, cu cititoare de ecran și pe ecrane cu contrast mare (WCAG 2.2 AA). Auditul automat prinde regresiile; testarea manuală prinde ce nu poate prinde o unealtă.

## Verificări automate

| Unealtă | Ce verifică | Unde rulează |
| --- | --- | --- |
| `@axe-core/playwright` (`apps/web/e2e/a11y.spec.ts`) | Explorare, pagina de traseu, planificator, autentificare, `/safety` și cont, în temele luminoasă, întunecată și „Soare”. Eșuează la încălcări `serious` sau `critical`. | `pnpm --filter @montaro/web test:e2e` și jobul `js` din CI |
| Lighthouse CI (`.lighthouserc.json`, jobul `lighthouse`) | Aceleași pagini, pe aplicația construită, cu API-ul simulat. Praguri: accesibilitate ≥ 95, bune practici ≥ 90. | `.github/workflows/lighthouse.yml` |

Ambele folosesc API-ul simulat din `tools/mock-api/` (aceleași fixture-uri JSON). Lipsa unei date în fixture nu se rezolvă cu excepții în test: un test nu ascunde o încălcare fără motiv documentat în el.

Rulare locală a auditului Lighthouse:

```bash
NEXT_PUBLIC_API_URL=http://localhost:8787 pnpm --filter @montaro/web build
npx @lhci/cli@0.15.1 autorun --config=.lighthouserc.json
```

## Planul de testare manuală

Se rulează înainte de fiecare lansare și când se schimbă o pagină principală. Fiecare scenariu se parcurge pe cele șase pagini din lista de verificare de mai jos, în română și în engleză.

| Scenariu | Cum se rulează | Ce trebuie să meargă |
| --- | --- | --- |
| NVDA + Firefox (Windows) | Pornește NVDA, deschide pagina, navighează cu `H` (titluri), `D` (repere), `K` (linkuri), `B` (butoane), `F` (câmpuri). | Fiecare control are nume și rol anunțat. Titlurile formează o ierarhie logică. Erorile și mesajele de stare sunt anunțate (`role="alert"` / `role="status"`). Harta are o alternativă text (lista de trasee, descrierea traseului). |
| VoiceOver iOS | Activează VoiceOver, glisează stânga/dreapta prin pagină, folosește rotorul (titluri, repere, linkuri). | Aceleași puncte ca la NVDA. Ținte de atingere ≥ 44×44 px. Nicio acțiune nu depinde de un gest fără alternativă. |
| TalkBack Android | Activează TalkBack, explorează prin atingere și cu glisări. | Aceleași puncte ca la VoiceOver. Ordinea de citire urmează ordinea vizuală. |
| Doar tastatura | Fără mouse: `Tab`, `Shift+Tab`, `Enter`, `Space`, `Esc`, săgeți. | Toate controalele sunt accesibile. Focusul e mereu vizibil și nu rămâne blocat (fără capcane de tastatură). Meniurile și dialogurile se închid cu `Esc`, iar focusul revine la declanșator. Linkul „Sari la conținut” funcționează. |
| Zoom 200% | Browser la 200% (și text mărit la 200%), fereastră de 1280 px. | Fără scroll orizontal, fără text tăiat sau suprapus, toate funcțiile rămân utilizabile. |
| Mișcare redusă | Activează „Reduce motion” în sistemul de operare. | Animațiile și mișcările hărții (zboruri, tranziții) se reduc sau dispar. Nimic nu clipește. |
| Tema „Soare” în lumină puternică | Alege tema „Soare”, ieși afară sau simulează lumină puternică la luminozitate maximă. | Fundal alb, text negru, contrast ridicat. Textul și simbolurile de pe hartă rămân lizibile. Informația nu depinde doar de culoare. |

## Lista de verificare pe pagină

Pentru fiecare pagină, bifează după fiecare scenariu de mai sus și notează problemele în issue-ul paginii.

| Pagină | Rută | Puncte specifice |
| --- | --- | --- |
| Explorare | `/` | Căutarea și filtrele au etichete; lista de trasee e alternativa la hartă; rezultatele se anunță. |
| Pagina de traseu | `/trails/<slug>` | Un singur `h1`; statisticile au etichete; butonul „Inversează sensul” are `aria-pressed`; linkul GPX are țintă ≥ 44 px; atribuirea OSM e citibilă. |
| Planificator | `/plan` | Fiecare punct al planului se poate adăuga și muta fără mouse; statisticile se anunță la schimbare. |
| Autentificare | `/login` | Câmpurile au etichete și `autocomplete`; erorile sunt legate de câmp și anunțate; nu se pierde focusul la trimitere. |
| Siguranță | `/safety` | Numărul de urgență e un link `tel:` cu țintă mare; textul nu transmite siguranța doar prin culoare; niciun traseu nu e declarat sigur. |
| Cont | `/account` | Navigarea între secțiuni e cu tastatura; formularele au etichete; confirmările acțiunilor sensibile sunt dialoguri accesibile. |

Rezultatele se trec în PR-ul sau issue-ul schimbării. O încălcare găsită manual primește mai întâi un test automat, dacă se poate, apoi se repară.
