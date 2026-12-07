# Publicarea aplicației mobile

Cum se construiește aplicația Montaro cu EAS și cum ajunge în App Store și Google Play. Configurația e în `apps/mobile/eas.json` și `apps/mobile/app.config.ts`, iar automatizarea în `.github/workflows/mobile.yml`.

În repo nu există chei, certificate sau parole. Conturile și credențialele le configurează un om, în issues-urile #51 (Apple Developer), #52 (Google Play) și #53 (Expo și EAS).

## Ce trebuie configurat de un om

| Unde                                                           | Nume                                                                             | Ce conține                                                                                       |
| -------------------------------------------------------------- | -------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| Secret GitHub                                                  | `EXPO_TOKEN`                                                                     | Tokenul unui cont robot Expo; fără el, jobul de build eșuează cu „Secretul EXPO_TOKEN lipsește”. |
| Variabilă GitHub                                               | `EAS_PROJECT_ID`                                                                 | ID-ul proiectului EAS (UUID).                                                                    |
| Variabilă GitHub                                               | `EAS_UPDATE_URL`                                                                 | `https://u.expo.dev/<EAS_PROJECT_ID>`.                                                           |
| Variabile EAS (mediile `development`, `preview`, `production`) | `EAS_PROJECT_ID`, `EAS_UPDATE_URL`, `EXPO_PUBLIC_API_URL`                        | Aceleași valori; build-ul de pe serverele EAS citește `app.config.ts` cu ele.                    |
| Credențiale EAS                                                | iOS: certificat de distribuție, profil, cheia APNs; Android: keystore, cheia FCM | Se păstrează doar în EAS și în seiful organizației, nu în repo.                                  |
| EAS Update                                                     | canalele `development`, `preview`, `production`                                  | Câte unul pentru fiecare profil de build.                                                        |

Dacă `EAS_PROJECT_ID` sau `EAS_UPDATE_URL` lipsesc, `app.config.ts` nu le inventează: lasă ID-ul proiectului și adresa de actualizări neconfigurate, iar EAS refuză build-ul cu o eroare.

## Profilurile de build

| Profil        | Pentru ce                      | Distribuție | Canal EAS Update |
| ------------- | ------------------------------ | ----------- | ---------------- |
| `development` | dev client pentru dezvoltare   | internă     | `development`    |
| `preview`     | testare internă (Android: APK) | internă     | `preview`        |
| `production`  | App Store și Google Play       | magazine    | `production`     |

Versiunea aplicației vine din `apps/mobile/package.json`. `runtimeVersion` urmează versiunea aplicației (politica `appVersion`), deci o actualizare EAS Update ajunge doar la build-urile cu aceeași versiune. Numărul de build (`buildNumber`, `versionCode`) îl crește EAS la fiecare build `production`.

## Pașii de publicare

1. Crește `version` în `apps/mobile/package.json` printr-un PR obișnuit și fă merge după regulile din `CLAUDE.md`.
2. Creează tag-ul pe commit-ul de pe `main`: `git tag mobile-v<versiune>` și `git push origin mobile-v<versiune>`.
3. Workflow-ul „Mobile” verifică `EXPO_TOKEN`, apoi rulează `eas build --platform all --profile production --non-interactive`.
4. Când build-urile sunt gata în EAS, trimite-le în magazine: `eas submit --platform android --profile production` (pistă internă, ca ciornă) și `eas submit --platform ios --profile production` (TestFlight).
5. Testează build-ul din TestFlight și din pista internă Google Play pe cel puțin un telefon iOS și unul Android.
6. Completează fișa din magazin cu textele, capturile și etichetele de mai jos, apoi trimite aplicația la revizuire.
7. Corecturile mici de JavaScript, fără cod nativ nou, se publică pe canal: `eas update --channel production --message "<ce s-a schimbat>"`. Pentru orice schimbare nativă se face un build nou, cu versiune nouă.

Pe PR-urile care ating `apps/mobile/**`, același workflow rulează `npx expo-doctor`, `npx tsc --noEmit` și `npx jest`.

## Etichetele de confidențialitate

Aceleași răspunsuri pentru App Store („App Privacy”) și Google Play („Data safety”). Locația și activitățile sunt private implicit.

| Date                                                            | Se colectează | Scop                                                                     | Legate de utilizator | Urmărire publicitară |
| --------------------------------------------------------------- | ------------- | ------------------------------------------------------------------------ | -------------------- | -------------------- |
| Locația precisă                                                 | da            | funcționarea aplicației: poziția pe hartă și înregistrarea activităților | da                   | nu                   |
| Adresa de e-mail                                                | da            | contul utilizatorului                                                    | da                   | nu                   |
| Conținut creat de utilizator (activități, rapoarte, fotografii) | da            | funcționarea aplicației                                                  | da                   | nu                   |

- Nu există urmărire publicitară (fără „tracking” în sensul Apple, fără ID de publicitate).
- Datele nu se vând și nu se dau terților pentru publicitate.
- Datele sunt criptate în tranzit.
- Exportul datelor și ștergerea contului se declară în fișă doar după ce sunt disponibile în aplicația mobilă.

## Capturile de ecran

Pentru fiecare limbă (ro și en):

| Magazin     | Dispozitiv            | Dimensiune               |
| ----------- | --------------------- | ------------------------ |
| App Store   | iPhone 6,9"           | 1320 × 2868              |
| App Store   | iPhone 6,5"           | 1284 × 2778              |
| Google Play | telefon               | 1080 × 1920 sau mai mare |
| Google Play | imagine de prezentare | 1024 × 500               |

Ce arată capturile, în ordine:

1. Harta cu trasee din Carpați și atribuirea „© OpenStreetMap contributors”.
2. Pagina unui traseu: distanță, diferență de nivel, marcaj și condiții (cu „necunoscut” unde lipsesc datele).
3. Planificarea unei ture.
4. Înregistrarea unei activități, cu mențiunea că e privată implicit.
5. Hărțile descărcate pentru folosire fără semnal.
6. Ecranul de siguranță, cu numerele de urgență.

Capturile folosesc date reale din OpenStreetMap, nu trasee inventate, și nu prezintă niciun traseu ca fiind sigur.

## Textele magazinelor

### Română

- **Nume:** Montaro
- **Subtitlu (App Store, 30 de caractere):** Drumeții în munții României
- **Descriere scurtă (Google Play, 80 de caractere):** Hărți, trasee și planificare pentru drumeții în munții din România.
- **Descriere:**

  Montaro te ajută să descoperi și să planifici drumeții în munții din România.

  - Hartă topografică cu trasee marcate, din datele OpenStreetMap.
  - Detaliile fiecărui traseu: distanță, diferență de nivel, marcaj și condiții cunoscute.
  - Planificarea turei și hărți descărcate pentru zonele fără semnal.
  - Înregistrarea activităților, private implicit.
  - Numerele de urgență la îndemână.

  Condițiile de pe munte se schimbă repede. Informațiile din aplicație pot fi incomplete, iar decizia de a pleca pe traseu îți aparține. Datele hărții: © OpenStreetMap contributors.

- **Cuvinte cheie (App Store):** drumeții,munte,trasee,hartă,Carpați,turism,offline

### English

- **Name:** Montaro
- **Subtitle (App Store, 30 characters):** Hiking in Romania's mountains
- **Short description (Google Play, 80 characters):** Maps, trails and planning for hiking in Romania's mountains.
- **Description:**

  Montaro helps you discover and plan hikes in Romania's mountains.

  - Topographic map with marked trails, from OpenStreetMap data.
  - Details for each trail: distance, elevation gain, waymarks and known conditions.
  - Trip planning and downloaded maps for areas without signal.
  - Activity recording, private by default.
  - Emergency numbers close at hand.

  Mountain conditions change quickly. The information in the app may be incomplete, and the decision to go out on a trail is yours. Map data: © OpenStreetMap contributors.

- **Keywords (App Store):** hiking,mountains,trails,map,Carpathians,outdoor,offline
