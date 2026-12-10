---
title: Politica de confidențialitate
version: "2"
status: draft
effective_date: null
---

## Cine suntem

Operatorul datelor tale personale este **[de completat: denumirea operatorului]**, **[de completat: date de identificare și adresa operatorului]**. Contact pentru date personale: **[de completat: adresa de e-mail de contact]**. Ciorna de față descrie ce face aplicația Montaro în prezent și nu a fost încă revizuită juridic.

## Ce date colectăm

- **Cont:** adresa de e-mail, numele afișat, limba aleasă, parola (păstrată doar ca hash, niciodată în clar), versiunea termenilor acceptată și data acceptării. Cu verificarea în doi pași, păstrăm secretul TOTP criptat și codurile de recuperare (hash). Dacă te înregistrezi cu Google sau Apple, primim de la furnizor adresa de e-mail (la Apple, uneori o adresă de redirecționare privată) și numele.
- **Sesiuni și securitate:** un token de sesiune (păstrat doar ca hash), data creării și a ultimei folosiri, browserul sau dispozitivul (user agent) și o adresă IP trunchiată (doar prefixul, nu adresa completă), ca să poți vedea și închide sesiunile.
- **Conținutul tău:** activități înregistrate și trasee GPX, planuri de tură, trasee salvate și colecții, recenzii și rapoarte, jurnal de activitate, echipament, grupuri, fotografii, setări de notificări și zone de confidențialitate.
- **Fotografii:** sunt recodate din pixeli la încărcare, deci metadatele EXIF (inclusiv coordonatele GPS) nu se păstrează.
- **Plăți (planul de suporter, dacă îl folosești):** starea abonamentului și identificatori ai plății. Datele cardului sunt prelucrate de furnizorul de plăți, nu de noi.
- **Notificări pe mobil:** un identificator al dispozitivului pentru trimiterea notificărilor push, doar dacă le activezi.
- **Date tehnice:** jurnale ale serverului pentru funcționare și securitate. Parolele, token-urile, adresele de e-mail și coordonatele sunt eliminate din jurnale, iar rapoartele de erori trec prin același filtru.
- **Cookie-uri și date locale:** vezi Politica de cookies. Nu folosim cookie-uri de analiză sau de publicitate.

## De ce folosim datele

- Ca să-ți oferim contul și funcțiile aplicației: autentificare, salvarea activităților și a planurilor, afișarea pe hartă (executarea contractului).
- Ca să trimitem e-mailuri necesare: confirmarea adresei, resetarea parolei, confirmarea ștergerii contului, exportul datelor (executarea contractului).
- Ca să trimitem notificări push și să partajezi poziția cu persoanele alese de tine, doar dacă activezi aceste funcții (consimțământ, pe care îl poți retrage oricând).
- Pentru securitate, prevenirea abuzurilor și limitarea cererilor (interes legitim).
- Ca să respectăm obligațiile legale, de exemplu cele contabile la plăți.

Nu vindem datele tale și nu le folosim pentru publicitate.

## Locația și activitățile

- Locația și activitățile sunt **private implicit**. Nimic nu devine vizibil altcuiva fără o acțiune explicită a ta.
- Poziția ta este folosită pe dispozitiv pentru hartă și navigare. Pe server ajunge doar dacă înregistrezi o activitate, o salvezi sau pornești partajarea în timp real.
- La partajarea în timp real, persoanele cu linkul văd poziția cât timp partajarea este activă. Pozițiile se șterg definitiv la 24 de ore după încheierea partajării.
- Poți crea **zone de confidențialitate** (rază de 200, 500 sau 1000 m) în jurul unor locuri, de exemplu acasă.
- Funcțiile care cer coordonate de la un serviciu extern (de exemplu vremea) trimit coordonatele locului cerut, nu contul tău.

## Cât păstrăm datele

- Datele contului și conținutul tău: cât timp ai contul.
- Sesiunile: expiră la 30 de zile de la ultima folosire sau când le închizi.
- Ștergerea contului: o ceri din setări; se face după 30 de zile, perioadă în care o poți anula. După aceea, datele tale sunt șterse din toate modulele aplicației.
- Exportul datelor: fișierul generat este disponibil 7 zile, apoi este șters; poți cere un export la fiecare 24 de ore.
- Copiile de rezervă ale bazei de date se păstrează aproximativ 4 săptămâni (copii complete săptămânale, plus arhivarea modificărilor din ultimele 7 zile). Datele șterse dispar din ele odată cu expirarea copiilor.
- Obligații legale (de exemplu documente contabile): pe durata cerută de lege **[de completat: durata de păstrare]**.

## Drepturile tale

Conform GDPR ai dreptul la:

- **acces** la datele tale și la o copie a lor: poți cere un **export** al datelor din setările contului;
- **rectificare**: îți poți edita profilul în aplicație;
- **ștergere**: poți cere ștergerea contului din setări;
- **restrângerea** prelucrării și **opoziție** la prelucrările bazate pe interes legitim;
- **portabilitate**: exportul este într-un format structurat;
- **retragerea consimțământului**, oricând, pentru funcțiile care se bazează pe el (notificări, partajarea poziției);
- **plângere** la autoritatea de supraveghere: Autoritatea Națională de Supraveghere a Prelucrării Datelor cu Caracter Personal (ANSPDCP).

Pentru orice cerere scrie-ne la adresa de contact de mai sus.

## Furnizori și transferuri

Folosim furnizori care prelucrează date în numele nostru. Lista de mai jos reflectă ce rulează acum; se poate schimba (de exemplu la mutarea pe un server propriu), iar versiunea nouă a politicii o va reflecta. Furnizorii finali și locul prelucrării: **[de completat: lista finală a furnizorilor, țara și garanțiile pentru transferuri în afara SEE]**.

- **Baza de date:** MongoDB Atlas sau MongoDB pe server propriu.
- **Găzduire:** Render (temporar) și, la mutare, un server închiriat (cel mai probabil Hetzner).
- **Stocare fișiere și hărți:** Cloudflare R2 (fotografii, tile-uri de hartă).
- **Autentificare cu cont extern:** Google și Apple, doar dacă alegi această metodă.
- **E-mail:** un furnizor SMTP **[de completat: furnizorul de e-mail]**.
- **Notificări push pe mobil:** serviciul Expo, doar dacă activezi notificările.
- **Plăți:** Stripe, doar pentru planul de suporter.
- **Căutare cu AI:** textul întrebării tale este trimis furnizorului modelului de limbaj (Anthropic), doar când folosești această funcție; nu trimitem contul sau adresa ta de e-mail.
- **Vreme:** Open-Meteo și MET Norway primesc coordonatele locului pentru care ceri prognoza.
- **Rapoarte de erori:** GlitchTip, fără corpuri de cereri, cookie-uri, e-mailuri sau coordonate.
- **Integrări cu dispozitive și platforme de sport** (Strava, Garmin, Polar, Suunto, Coros, Wahoo): doar dacă îți conectezi tu contul; poți deconecta oricând.

Cu furnizorii care ne prelucrează datele încheiem sau folosim acorduri de prelucrare conform GDPR.

## Contact

Întrebări și cereri despre datele tale personale: **[de completat: adresa de e-mail de contact]**. Despre cookie-uri: Politica de cookies.
