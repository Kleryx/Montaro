# ADR 0004: Planurile Gratuit și Montaro Plus

- Stare: acceptat
- Data: 2026-12-10

## Decizie

Montaro are două planuri: **Gratuit** și **Montaro Plus**, un plan plătit, lunar sau anual cu
reducere. Aplicația se bazează mult pe funcții AI, iar o parte din ele costă la fiecare cerere;
planul plătit acoperă acest cost.

Până acum abonamentul „Susținător” (19 lei/lună, 149 lei/an) nu deblochează nimic
(`modules/billing/service.py`). Montaro Plus îl înlocuiește și păstrează aceste prețuri de pornire.

### Ce intră în fiecare plan

**Gratuit**

- harta, traseele, căutarea, planificarea, salvarea și GPX-ul;
- tot ce ține de siguranță: alerte, vreme pe traseu, urgență, plan de tură, partajare live;
- căutarea AI, cu limită zilnică, inclusiv fără cont, pe pagina de pornire (landing).

**Montaro Plus**

- mai multe cereri AI pe zi;
- asistentul AI pe traseu și planificarea cu AI, fără limită strictă (fair use);
- echipamentul calculat complet (#708);
- straturile avansate (#712, #713, #714) și vremea animată;
- hărți offline pe zonă întreagă, pe mobil;
- statistici avansate și sincronizarea între dispozitive;
- colecții și export fără limite.

Valorile exacte ale limitelor (cereri AI pe zi pe plan, plafonul fair use, numărul de colecții și
de exporturi din planul Gratuit) sunt **de stabilit de owner**. Se pun în configurarea de planuri
(vezi mai jos) și se pot schimba fără un ADR nou.

### Prețuri de pornire

| Perioadă | Preț de pornire |
| --- | --- |
| Lunar | 19 lei/lună |
| Anual | 149 lei/an (aproximativ 35% reducere față de 12 luni plătite lunar) |
| Probă gratuită | 14 zile |

Sunt prețuri de pornire și se pot schimba. Prețurile reale din Stripe, identificatorii lor și
orice date de cont nu se pun în repo; se citesc din configurare.

## Regula fixă: siguranța și navigarea nu se plătesc

Nicio funcție de siguranță sau de navigare nu stă în spatele unui plan plătit, indiferent de planul
utilizatorului: alerte oficiale, vreme pe traseu, urgență (112), plan de tură, partajare live și
locația de urgență. Același lucru e valabil pentru navigare: **GPX-ul și traseele salvate offline
rămân gratuite**.

În cod, regula înseamnă că modulele `alerts`, `live_share`, `trip_plans`, `weather`,
`weather_warnings`, `avalanche`, `hazards`, `trail_exits`, `trails`, `trail_profile`, `trail_gpx`,
`pois`, `saved_trails`, `plans`, `routing`, `gpx` și `mapconfig` **nu importă** `billing` sau
`entitlements`. Regula e verificată de `test_never_gated.py`.

Un plan nou sau o schimbare de plan nu poate muta o funcție de siguranță în spatele plății. Dacă
cineva propune asta, propunerea se respinge, nu se negociază cu limite.

## Cum se schimbă planurile

Ce intră în fiecare plan se va mai schimba și poate apărea un al treilea plan. De aceea:

- planurile și drepturile (entitlements) stau **într-un singur fișier de configurare**; detaliile
  se construiesc în #741;
- un plan nou sau o funcție mutată între planuri se face doar în acel fișier. **Nu cere cod în
  alte module**;
- API-ul și web-ul verifică drepturile din aceeași sursă, nu din liste proprii.

## Ce înseamnă pentru agenți

- Funcțiile Plus se leagă de un drept din fișierul de configurare, nu de numele planului.
- Când o funcție Plus nu e disponibilă, aplicația arată clar că necesită Plus, cu text în română
  și în engleză. Nu se arată un succes fals și nu se blochează tăcut.
- Lucrul pe plăți, limite AI, pagina de prețuri, insigna Plus, facturi și abonamentul pe mobil e în
  #741–#746. Ce cere conturi sau chei externe (Stripe, facturare, App Store, Google Play) se trece
  în issues `human-todo`.

## Consecințe

- Planul Gratuit rămâne complet pentru descoperit, planificat și mers pe munte în siguranță; Plus
  adaugă comoditate și funcții AI.
- Costul AI e limitat pe plan și pe aplicație (#742), nu lăsat deschis.
- Referințele la „Susținător” din cod și texte se înlocuiesc cu Montaro Plus pe măsură ce se
  construiesc #741–#746.
- `CLAUDE.md` nu se schimbă prin acest ADR. O mențiune acolo se adaugă doar dacă owner-ul o cere
  în PR.

Decizia aparține lui Teo, ca owner al proiectului.
