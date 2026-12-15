# Dezvoltare locală pe telefon (Android)

Cum rulezi aplicația mobilă pe telefon în timp ce scrii cod: schimbările apar pe ecran imediat, logurile și erorile apar în terminal. Pentru publicarea în magazine vezi [publicare.md](publicare.md).

## Ce trebuie o singură dată

1. **Build-ul de dezvoltare** (o aplicație separată de cea „preview”, cu meniu de dezvoltare). Se refăce doar când adaugi un modul nativ nou; pentru cod JS/TS nu.

   ```bash
   cd apps/mobile && set -a && . ./.env && set +a && npx -y eas-cli@latest build --profile development --platform android
   ```

   `eas` nu e instalat global: rulează prin `npx`. Comanda încarcă întâi `apps/mobile/.env`, pentru că `app.config.ts` citește `EAS_PROJECT_ID` și `EAS_UPDATE_URL` din mediu. La final, instalezi APK-ul pe telefon din linkul sau codul QR afișat.

2. **`apps/mobile/.env`** (ignorat de git, nu se pune în repo). Pe telefon `localhost` înseamnă telefonul, deci se folosește IP-ul Mac-ului din Wi-Fi (`ipconfig getifaddr en0`):

   ```
   EXPO_PUBLIC_API_URL=http://<IP-Mac>:8000
   EXPO_PUBLIC_WEB_URL=http://<IP-Mac>:3000
   EAS_PROJECT_ID=<id-ul proiectului din contul Expo>
   EAS_UPDATE_URL=https://u.expo.dev/<id-ul proiectului>
   ```

3. **Serverele locale accesibile din rețea**, nu doar pe Mac:
   - API-ul (uvicorn) pornește cu `--host 0.0.0.0`;
   - Martin ascultă pe `0.0.0.0:3001`;
   - în `.env` din rădăcină, `MONTARO_MAPCONFIG_TILES_PUBLIC_URL=http://<IP-Mac>:3001`, ca API-ul să dea telefonului adrese de tile-uri pe care le poate accesa.

   Aceste setări sunt în configurarea locală a agentului (`.claude/dev.sh`, `.claude/martin.yaml`, `.claude/launch.json`), care nu e în repo.

## La fiecare sesiune

1. Pornești serverele locale (Redis, Martin, API, web) și Metro în modul dev client:

   ```bash
   pnpm --filter @montaro/mobile exec expo start --dev-client
   ```

2. Pe telefon, pe același Wi-Fi cu Mac-ul, deschizi aplicația Montaro de dezvoltare. Dacă nu găsește singură serverul: „Enter URL manually” → `http://<IP-Mac>:8081`.
3. La fiecare fișier salvat, ecranul se actualizează. Logurile apar în terminalul lui Metro; tasta `j` deschide React Native DevTools (componente, rețea, breakpoint-uri).

## De știut

- **IP-ul Mac-ului se schimbă** când schimbi rețeaua sau după repornirea routerului. Îl actualizezi în `apps/mobile/.env` și în `.env` din rădăcină, apoi repornești serverele și Metro.
- **Serverele locale sunt vizibile pentru oricine din aceeași rețea Wi-Fi.** Acasă e în regulă; într-o rețea publică nu le porni așa.
- **Un Martin vechi rămas pornit** ține portul 3001 și împiedică pornirea celui nou, cu setările noi. Verifici cu `lsof -nP -iTCP:3001 -sTCP:LISTEN`.
- Fără Android Studio nu ai `adb` (loguri native) și nici emulator; pentru dezvoltare pe telefon nu sunt necesare.
