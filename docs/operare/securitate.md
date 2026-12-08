# Securitate

Acest document mapează controalele existente ale Montaro pe categoriile OWASP ASVS 4.0, nivelul 2, și descrie politica de raportare a vulnerabilităților. Nu este o certificare: fiecare rând spune ce există în cod și ce lipsește. Golurile sunt trecute explicit, ca să nu se creadă că sunt acoperite.

## Raportarea vulnerabilităților

- Raportează privat, nu într-un issue public. Canalul implicit este „Report a vulnerability” din fila Security a repository-ului GitHub (`https://github.com/Kleryx/Montaro/security/advisories/new`). Adresa e publicată și în `/.well-known/security.txt` (RFC 9116) și se poate schimba cu `MONTARO_SECURITY_CONTACT` (`mailto:` sau https).
- Include: ce ai găsit, pașii de reproducere, versiunea sau adresa afectată și impactul estimat. Nu accesa, nu modifica și nu șterge datele altor utilizatori, nu face teste de refuz al serviciului și nu publica detaliile înainte de remediere.
- Confirmăm primirea în 5 zile lucrătoare și dăm o primă evaluare în 10 zile lucrătoare. Remedierea are prioritate după gravitate (critic și ridicat înaintea restului); anunțăm raportorul când e livrată.
- Cercetarea de bună-credință, în limitele de mai sus, nu va fi urmărită juridic de proiect.
- `security.txt` expiră la un an de la fiecare răspuns (valoarea `Expires` e calculată la cerere), deci nu se învechește.

## Antete de securitate

| Unde | Antete |
| --- | --- |
| Web (`apps/web/next.config.ts`, toate paginile) | `Content-Security-Policy`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: geolocation=(self), camera=(), microphone=()` |
| API (`core/security_headers.py`) | `X-Content-Type-Options: nosniff` pe toate răspunsurile; `Cache-Control: no-store` pe `/api/v1/auth/*` și `/api/v1/me*` |

CSP-ul pornește de la `default-src 'self'`. Sursele externe vin din configurare, iar o sursă lipsă nu se adaugă:

| Variabilă | Ce permite |
| --- | --- |
| `NEXT_PUBLIC_API_URL` | `connect-src` către API (gol = același domeniu, prin `MONTARO_API_ORIGIN`) |
| `MONTARO_TILES_BASE_URL` | `connect-src` și `img-src` pentru tile-uri, sprite și fonturi de hartă |
| `MONTARO_MEDIA_PUBLIC_URL` | `img-src` pentru fotografii (aceeași adresă ca `public_url` din modulul photos) |
| `NEXT_PUBLIC_SENTRY_DSN` | `connect-src` către GlitchTip |
| `MONTARO_UPLOAD_ORIGINS` | `connect-src` către endpoint-ul S3 al URL-urilor presemnate de încărcare (URL-uri separate prin virgulă). Dacă lipsește, `connect-src` permite orice origine `https:`, ca încărcările de fotografii să nu se blocheze; în producție setează-l. |

Variabilele se citesc la build; după ce le schimbi, rebuild-ul e obligatoriu. Fără `MONTARO_TILES_BASE_URL` și `MONTARO_MEDIA_PUBLIC_URL` în producție, harta și imaginile sunt blocate de browser: setează-le în mediul de deploy.

Excepții cunoscute: `style-src` și `script-src` au `'unsafe-inline'` (Next.js pune scripturi inline pentru hidratare; un nonce ar cere un proxy care rescrie fiecare răspuns). În dezvoltare se adaugă `'unsafe-eval'` și WebSocket-ul local pentru HMR. Mai sunt setate `object-src 'none'`, `base-uri 'self'`, `form-action 'self'`, `frame-ancestors 'none'`.

## Maparea pe OWASP ASVS 4.0, nivelul 2

| Capitol ASVS | Control existent | Unde | Goluri |
| --- | --- | --- | --- |
| V2 Autentificare | Parole cu argon2id (`time_cost=3`, 64 MiB), listă de parole comune, lungime minimă și maximă; verificare cu hash fals pentru conturi inexistente; MFA cu TOTP, secretul criptat; blocare după 5 încercări eșuate în 15 minute | `modules/auth/crypto.py`, `service.py`, `mfa.py`, `totp.py` | Nu există verificare împotriva parolelor din breșe publice, în afară de lista locală. |
| V3 Sesiuni | Token opac pe server, cookie `HttpOnly`, `Secure` în producție, `SameSite=Lax`, expirare de 30 de zile cu prelungire la folosire; sesiunile se pot invalida | `modules/auth/router.py`, `service.py` | Expirarea absolută nu e separată de cea la inactivitate. |
| V4 Controlul accesului | Dependențe `get_current_user` și `require_roles` (rol global sau cu domeniu); vizibilitate privată implicit | `core/security.py`, `core/visibility.py` | Fiecare modul își aplică singur verificările de proprietar; nu există test automat care să parcurgă toate rutele. |
| V5 Validare și codare | Scheme Pydantic pe orice intrare; validatoare `$jsonSchema` în MongoDB; interogări MongoDB construite din valori tipate, fără concatenare de șiruri | `modules/*/schemas.py`, `modules/*/schema.py` | Nu există un scaner dedicat pentru injecții NoSQL. |
| V7 Erori și loguri | Loguri JSON cu chei sensibile eliminate (parole, token-uri, e-mail, coordonate) și secrete din căi mascate; erorile către GlitchTip trec prin `before_send` care scoate corpuri, cookie-uri, antete, e-mailuri și coordonate; format de eroare unic | `core/logging.py`, `core/errors_tracking.py`, `core/errors.py` | Jurnalul de audit acoperă doar acțiunile administrative (`core/audit.py`). |
| V8 Protecția datelor | Locația și activitățile sunt private implicit; export și ștergere de date per modul; fotografiile sunt recodate din pixeli, deci fără EXIF/GPS | `modules/data_export`, `modules/data_deletion`, `modules/photos/processing.py` | Nu există criptare la nivel de câmp, în afară de secretul TOTP. |
| V9 Comunicații | HTTPS terminat la Caddy/Vercel; cookie `Secure`; CORS limitat la originile configurate (`MONTARO_CORS_ORIGINS`) | `infra/caddy`, `core/config.py` | `Strict-Transport-Security` nu e setat de aplicație; se configurează la nivel de proxy. |
| V10 Cod rău-intenționat | Dependabot, `pip-audit`, `pnpm audit`, gitleaks și Trivy în CI | `.github/dependabot.yml`, `.github/workflows/security.yml` | Nu se verifică semnături sau proveniența pachetelor. |
| V11 Logica de business | Limitarea cererilor pe rutele costisitoare (rutare, meteo, căutare AI, asistent) | `core/ratelimit.py` | Limitarea nu acoperă toate rutele de scriere. |
| V12 Fișiere și resurse | Încărcări cu tip și dimensiune limitate (20 MiB, 100 de milioane de pixeli), tipuri permise `jpeg`, `png`, `webp`, `heic`, procesare asincronă, bucket separat pentru media | `modules/photos/service.py`, `processing.py`, `settings.py` | Nu există scanare antivirus. |
| V13 API | Prefix `/api/v1`, JSON, erori uniforme, paginare cu maximum 100; CSRF pe cererile cu cookie de sesiune | `main.py`, `core/pagination.py`, `core/security.py` | — |
| V14 Configurare | Fără secrete în repository (gitleaks); configurare prin variabile de mediu; antete de securitate; imagini Docker pe versiuni fixate | `core/config.py`, `infra/docker` | Imaginile nu sunt fixate după digest. |

### CSRF

Cererile `POST`, `PUT`, `PATCH` și `DELETE` făcute cu cookie de sesiune trebuie să trimită în `X-CSRF-Token` valoarea cookie-ului `montaro_csrf` (double submit, comparare în timp constant). Verificarea e dependență pe toate rutele (`include_api_router`). Cookie-ul de sesiune e `SameSite=Lax`.

### SSRF

Apelurile HTTP către exterior trec prin `core/http.py` (timeout implicit de 10 secunde) și merg către adrese fixe din configurare (rutare, OSM, furnizori OAuth, model AI), nu către adrese date de utilizator. Nu există o listă de adrese permise aplicată în client; orice funcție nouă care preia un URL de la utilizator trebuie să adauge întâi o astfel de verificare.

### Secrete

Cheile și parolele se citesc din variabile de mediu. Furnizorul neconfigurat răspunde `503 provider_not_configured`, nu un succes fals. `gitleaks` rulează pe tot istoricul la fiecare PR; dacă o cheie ajunge totuși în repository, schimb-o imediat la furnizor, abia apoi curăță istoricul.

## Verificările automate (`.github/workflows/security.yml`)

Rulează la fiecare PR, la fiecare push pe `main`, săptămânal (luni) și manual. Orice constatare cu severitate ridicată sau critică oprește jobul.

| Job | Ce face |
| --- | --- |
| `pip-audit` | Exportă `uv.lock` și caută vulnerabilități cunoscute, cu `--strict`. |
| `pnpm-audit` | `pnpm audit --prod --audit-level=high` pe dependențele de producție. |
| `gitleaks` | Caută secrete în tot istoricul. |
| `trivy` | Scanează fișierele din repository (vulnerabilități, secrete, configurări) la severitate `HIGH` și `CRITICAL`. |

Dependabot deschide săptămânal PR-uri pentru npm, uv, GitHub Actions și Docker (`infra/docker`). Un PR de securitate se tratează înaintea celorlalte.

Cum verifici local că un job pică: `pip-audit` pe un fișier cu `urllib3==1.26.4` și `pnpm audit --prod --audit-level=high` într-un proiect cu `lodash@4.17.15` ies cu cod 1.
