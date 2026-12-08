# Runbook de operare Montaro

Pentru fiecare alertă din `infra/monitoring/prometheus/alerts.yml`: ce înseamnă, cauzele probabile și pașii de rezolvare. Alertele ajung pe e-mail la `MONTARO_OPS_EMAIL` (Alertmanager). Titlul fiecărei secțiuni este numele exact al alertei.

Comenzile presupun serverul de producție și stiva din `infra/prod/docker-compose.prod.yml`. Monitorizarea se pornește separat:

```bash
docker compose -f infra/monitoring/docker-compose.monitoring.yml \
  --env-file infra/prod/.env --env-file infra/monitoring/.env up -d
```

Interfețele (Prometheus 9090, Alertmanager 9093, Grafana 3030, Uptime Kuma 3001, GlitchTip 8001) ascultă doar pe `127.0.0.1`: se ajunge la ele printr-un tunel SSH (`ssh -L 3030:127.0.0.1:3030 server`). Tablourile Grafana sunt în folderul „Montaro”: API, Baza de date, Tile-uri și rutare, Importuri.

Nimic din metrici sau din erori nu conține date personale: metricile au doar șabloane de rute, metode și clase de status, iar erorile trec prin `before_send`, care scoate corpurile cererilor, cookie-urile, anteturile, e-mailurile și coordonatele. Dacă vezi în GlitchTip sau Grafana o locație ori un e-mail, tratează-l ca pe o eroare de securitate: oprește trimiterea (scoate `SENTRY_DSN`), notează în incident și repară filtrul.

## ApiHigh5xxRate

Peste 2% din cererile API-ului răspund cu 5xx, timp de 5 minute.

Cauze probabile: o versiune nouă cu o eroare; baza de date sau Redis indisponibile; un serviciu extern căzut; resurse epuizate (memorie, disc).

Pași:

1. Deschide tabloul „API” și vezi ce rute dau 5xx (panoul „Cereri pe rută”).
2. Vezi erorile în GlitchTip (grupate după excepție) și logurile: `docker compose -f infra/prod/docker-compose.prod.yml logs --tail=200 api`.
3. Dacă a început după un deploy, revino la tag-ul anterior (`MONTARO_IMAGE_TAG`) și repornește `api` și `worker`.
4. Dacă alerta `DatabaseDown` e și ea activă, rezolvă întâi baza de date.
5. Anunță pe pagina de status dacă utilizatorii sunt afectați mai mult de 10 minute.

## ApiHighLatencyP95

p95 al duratei cererilor depășește 1 secundă, timp de 10 minute.

Cauze probabile: interogări lente sau fără index; baza de date încărcată; un import mare care rulează; CPU sau memorie insuficiente.

Pași:

1. În tabloul „API”, vezi panoul de latență și rutele cu cel mai mult trafic.
2. În tabloul „Baza de date”, verifică operațiile pe secundă și conexiunile.
3. Verifică dacă rulează un import (tabloul „Importuri”); dacă da, așteaptă sau amână-l.
4. `docker stats` arată consumul de CPU și memorie. Dacă lipsesc resursele, mărește serverul sau limitează jobul care consumă.
5. Dacă ruta lentă e una nouă, deschide un issue cu ruta și durata.

## DiskUsageHigh

Un disc e ocupat peste 80%.

Cauze probabile: loguri Docker mari; imagini Docker vechi; volumul MongoDB; date de import în `MONTARO_DATA_DIR`; backupuri păstrate local.

Pași:

1. `df -h` și `du -xh --max-depth=2 /var/lib/docker /srv/montaro | sort -h | tail -20` arată ce ocupă spațiu.
2. Șterge imaginile nefolosite: `docker image prune -a` (după ce verifici că stiva rulează) și build cache: `docker builder prune`.
3. Șterge din `MONTARO_DATA_DIR` fișierele de import vechi, păstrând ce folosește stiva (tiles, sprite-uri, fonturi, date GraphHopper).
4. Nu șterge niciodată manual fișiere din volumul MongoDB. Dacă baza e cea care crește, mărește discul.
5. La 90% sau mai mult, tratează ca incident: baza de date poate refuza scrieri.

## DatabaseDown

MongoDB nu răspunde (exportatorul raportează `mongodb_up 0`, API-ul raportează `montaro_db_up 0`, sau exportatorul lipsește), timp de 2 minute.

Cauze probabile: containerul `db` oprit sau repornit; disc plin; memorie epuizată (OOM); credențiale schimbate.

Pași:

1. `docker compose -f infra/prod/docker-compose.prod.yml ps db` și `logs --tail=200 db`.
2. Disc plin: vezi `DiskUsageHigh`, eliberează spațiu, apoi `docker compose ... restart db`.
3. OOM: `dmesg | grep -i oom`; repornește `db` și mărește memoria.
4. Dacă `mongodb_up` e 1 dar `montaro_db_up` e 0, problema e între API și bază: verifică `MONGODB_URL` și rețeaua Docker.
5. Dacă datele par stricate, nu șterge volumul: restaurează din ultimul backup într-un mediu separat și verifică înainte să înlocuiești.
6. Pune un anunț pe pagina de status: aplicația nu poate funcționa fără bază.

## BackupTooOld

Ultimul backup reușit are mai mult de 26 de ore, sau metrica lipsește, timp de 30 de minute.

Metrica `montaro_backup_last_success_timestamp_seconds` vine dintr-un fișier text pe care scriptul de backup îl scrie la sfârșitul unei rulări reușite, în `MONTARO_BACKUP_METRICS_DIR` (citit de `node-exporter`). Scriptul scrie întâi într-un fișier temporar și îl mută peste cel final:

```bash
printf 'montaro_backup_last_success_timestamp_seconds %s\n' "$(date +%s)" \
  > "$MONTARO_BACKUP_METRICS_DIR/backup.prom.tmp" \
  && mv "$MONTARO_BACKUP_METRICS_DIR/backup.prom.tmp" "$MONTARO_BACKUP_METRICS_DIR/backup.prom"
```

Cauze probabile: backupul a eșuat (disc, spațiu în bucket, credențiale); jobul nu a pornit; scriptul nu scrie metrica; directorul nu e montat.

Pași:

1. Rulează backupul manual și citește eroarea.
2. Verifică spațiul din destinația backupului și credențialele ei.
3. Verifică `ls -l "$MONTARO_BACKUP_METRICS_DIR"` și că `node-exporter` vede directorul (`docker compose ... exec node-exporter ls /textfile`).
4. Până la un backup reușit, evită operațiile riscante (migrații, importuri mari).
5. După rezolvare, verifică în Prometheus că `time() - montaro_backup_last_success_timestamp_seconds` e mic.

## TlsCertificateExpiring

Un certificat TLS expiră în mai puțin de 14 zile.

Cauze probabile: Caddy nu poate reînnoi certificatul (DNS greșit, porturile 80 și 443 blocate, limită Let's Encrypt); Caddy oprit.

Pași:

1. `docker compose -f infra/prod/docker-compose.prod.yml logs --tail=200 caddy` și caută erori ACME.
2. Verifică DNS-ul domeniului și că porturile 80 și 443 ajung la server.
3. Repornește `caddy`; Caddy încearcă reînnoirea singur.
4. `echo | openssl s_client -connect domeniu:443 -servername domeniu 2>/dev/null | openssl x509 -noout -enddate` arată data reală.

## ScrapeTargetDown

Prometheus nu poate citi metricile unui serviciu (`up == 0`) timp de 5 minute. Eticheta `job` spune care.

Cauze probabile: serviciul e oprit; rețeaua `montaro-prod_default` nu e atașată; `/metrics` a dat eroare.

Pași:

1. Vezi pagina „Targets” din Prometheus (`/targets`) pentru eroarea exactă.
2. Pentru `api`: `docker compose ... logs api`. Pentru `mongodb`, `node`: repornește exportatorul.
3. Dacă toate țintele sunt jos, verifică că stiva de producție rulează și că monitorizarea e în aceeași rețea.
4. Cât ținta e jos, alertele care depind de ea nu se declanșează: tratează asta ca pe o problemă serioasă.

## ImportFailed

Ultimul import dintr-un tip (eticheta `kind`) are starea `failed` sau `aborted`, conform `import_runs`.

Cauze probabile: sursa de date indisponibilă; fișier corupt sau schimbat; disc plin; baza de date indisponibilă; import oprit manual.

Pași:

1. Vezi importul în panoul de administrare (importuri) sau în colecția `import_runs`; probleme detaliate apar în `import_issues`.
2. Citește logurile pipeline-ului: `docker compose -f infra/prod/docker-compose.prod.yml --profile pipelines logs --tail=200 pipelines`.
3. Repară cauza (spațiu, sursă, date) și relansează importul. Un import eșuat nu publică date parțiale: datele publicate rămân cele de la ultimul import reușit.
4. Alerta se stinge singură când ultimul import din acel tip reușește.
5. Dacă eșecul se repetă și afectează date afișate utilizatorilor, notează pe pagina de status că datele pot fi vechi.

## MartinDown

Serverul de tile-uri (Martin) nu răspunde la `/health`, timp de 3 minute. Harta nu se desenează.

Cauze probabile: containerul `martin` oprit; fișiere PMTiles lipsă sau corupte în `MONTARO_DATA_DIR/tiles`; configurație greșită.

Pași:

1. `docker compose -f infra/prod/docker-compose.prod.yml ps martin` și `logs --tail=200 martin`.
2. Verifică `ls -l $MONTARO_DATA_DIR/tiles` și permisiunile.
3. Repornește `martin`. Dacă nu pornește după o schimbare de configurație, revino la configurația anterioară (`infra/prod/martin.yaml`).
4. Anunță pe pagina de status că harta nu e disponibilă.

## GraphHopperDown

Serviciul de rutare (GraphHopper) nu răspunde la `/health`, timp de 3 minute. Calcularea traseelor între puncte nu funcționează; restul aplicației merge.

Cauze probabile: containerul oprit; memorie insuficientă (GraphHopper încarcă graful în memorie); graful lipsă sau corupt; pornire lentă după o actualizare.

Pași:

1. `docker compose -f infra/prod/docker-compose.prod.yml ps graphhopper` și `logs --tail=200 graphhopper`.
2. Verifică memoria (`docker stats`) și `ls -l $MONTARO_DATA_DIR/graphhopper`.
3. După o actualizare de date, pornirea poate dura câteva minute; așteaptă înainte de a repeta repornirea.
4. Dacă graful e corupt, reconstruiește-l cu pipeline-ul de rutare și repornește.

## Procesul de incident

1. **Detectare:** alerta pe e-mail, pagina de status sau raportul unui utilizator. Cine primește primul semnalul preia incidentul și scrie în canalul echipei „Preiau incidentul”.
2. **Evaluare:** ce nu merge, de când, cine e afectat (toți, o funcție, o regiune). Gravitate: critic (aplicația sau harta nu merg, date pierdute sau expuse), mediu (o funcție nu merge), scăzut (degradare fără impact vizibil).
3. **Comunicare:** pentru gravitate critică sau mediu mai lungă de 10 minute, publică un anunț pe pagina de status (Uptime Kuma), în română și în engleză: ce nu merge, ce știm, când revenim cu o actualizare. Fără detalii tehnice interne și fără date personale. Actualizează la fiecare 30 de minute cât durează.
4. **Remediere:** urmează secțiunea alertei. Prefer revenirea la versiunea anterioară în locul unei reparații grăbite. Nu modifica manual date în baza de producție fără a nota în incident ce ai făcut.
5. **Închidere:** confirmă că alertele s-au stins, închide anunțul de pe pagina de status cu o frază despre rezolvare.
6. **După incident:** în maximum 3 zile lucrătoare, un rezumat scurt (ce s-a întâmplat, cauza, ce am făcut, ce schimbăm ca să nu se repete) ca issue în repo. Dacă au fost expuse date personale sau locații, anunță proprietarii proiectului imediat: există obligații legale (GDPR) de notificare.

## Pagina de status

Pagina publică se creează din Uptime Kuma (`127.0.0.1:3001`): monitoare HTTP pentru site-ul web, `/api/v1/health` al API-ului și serverul de tile-uri, apoi o „Status Page” publică cu ele. Pagina se expune printr-un domeniu propriu (de exemplu `status.<domeniu>`) adăugat în Caddy. Pagina de status trebuie să ruleze separat de aplicație: dacă serverul principal cade, anunțul trebuie să rămână vizibil.

## Erori în aplicație (GlitchTip)

- API: pune `SENTRY_DSN` (cheia proiectului din GlitchTip) în mediul serviciilor `api` și `worker`.
- Web: pune `SENTRY_DSN` pentru server și `NEXT_PUBLIC_SENTRY_DSN` la build pentru browser.
- Fără DSN, urmărirea erorilor e oprită și nu pleacă nimic.
- Cu mai mulți workeri uvicorn, setează `PROMETHEUS_MULTIPROC_DIR` (un director gol, golit la pornire) pe `api`, ca metricile cererilor să fie agregate.
