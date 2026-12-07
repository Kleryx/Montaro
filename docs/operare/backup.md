# Backup și restaurare

Datele utilizatorilor (activități, planuri, contribuții) nu trebuie pierdute. Baza de date e MongoDB
(ADR 0002), iar backup-ul se face cu [Percona Backup for MongoDB](https://docs.percona.com/percona-backup-mongodb/)
(PBM) în containere lângă baza de date. Fișierele sunt în `infra/backup/`.

## Obiective

| Obiectiv | Valoare | Cum se obține |
| --- | --- | --- |
| RPO (pierdere maximă de date) | 5 minute | PBM arhivează oplog-ul în felii de 5 minute (`pitr.oplogSpanMin: 5`). |
| RTO (timp maxim până la restaurare) | 4 ore | Restaurare logică dintr-un singur bucket; durata se măsoară la testul lunar. |
| Retenție | 4 backup-uri complete, restaurare la orice moment din ultimele 7 zile | Vezi „Retenție” mai jos. |

## Ce rulează

Pornire peste compose-ul de producție (serviciul `db` devine un replica set cu un singur nod, fiindcă PBM
îl cere):

```bash
cd infra/backup
cp backup.env.example .env        # completează valorile goale; nu pune .env în git
docker compose -f ../prod/docker-compose.prod.yml -f docker-compose.backup.yml \
  --env-file ../prod/.env --env-file .env up -d
```

| Serviciu | Rol |
| --- | --- |
| `mongo-keyfile`, `rs-init` | Generează keyFile-ul, inițiază replica set-ul `rs0` și creează utilizatorul `pbm`. Idempotente. |
| `pbm-agent` | Agentul PBM: face backup-urile și arhivează oplog-ul continuu. |
| `backup-scheduler` | Aplică configurația PBM și rulează programul din `schedule.pbm` (UTC). |
| `media-sync` | Copia săptămânală a bucket-ului de media (`schedule.media`). |

Programul (UTC):

- **duminică 02:00:** backup complet (`backup.sh full`), apoi retenția;
- **luni-sâmbătă 02:00:** `backup.sh daily`: verifică PITR și că ultimul backup complet are cel mult 8 zile, apoi
  retenția; eșuează zgomotos dacă ceva nu e în regulă;
- **duminică 03:00:** `media-sync.sh` copiază bucket-ul `montaro-media` în bucket-ul de rezervă (`rclone copy`:
  nu șterge nimic din rezervă);
- **lunar, prima zi, 05:00 UTC:** testul de restaurare (`.github/workflows/backup-restore-test.yml`).

### Backup diferențial

MongoDB Community nu are backup diferențial (cel incremental fizic există doar în Percona Server for MongoDB).
Echivalentul folosit aici: oplog-ul arhivat continuu la 5 minute. Un backup complet duminică plus oplog-ul
acoperă fiecare zi, cu RPO mai bun decât un diferențial zilnic. Restaurarea reia oplog-ul peste ultimul
backup complet.

### Criptare

Backup-urile sunt criptate AES-256 (SSE-C): cheia `BACKUP_ENCRYPTION_KEY` (exact 32 de caractere) vine din
secret și PBM o trimite la fiecare cerere către S3. `render-config.sh` refuză să genereze o configurație
fără cheie. **Păstrează cheia și în afara serverului** (manager de parole al echipei): fără ea backup-urile nu
se pot citi. Activează sau schimbă criptarea doar pe un bucket gol.

### Retenție

`backup.sh` păstrează cele mai recente 4 backup-uri complete (`pbm delete-backup --older-than`, care șterge și
felile de oplog dinaintea lor). Patru backup-uri complete săptămânale acoperă aproximativ 28 de zile, deci
orice moment din ultimele 7 zile e restaurabil din ultimul backup complet dinaintea lui plus oplog.

## Restaurare completă

Folosește-o când baza de date e pierdută sau coruptă. Se pierd cel mult 5 minute de date.

1. Oprește aplicația, ca să nu scrie în timpul restaurării:
   `docker compose -f ../prod/docker-compose.prod.yml stop api worker pipelines scheduler`.
2. Pe un server nou (sau după ștergerea volumului `db-data`), pornește doar baza de date și PBM:
   `docker compose -f ../prod/docker-compose.prod.yml -f docker-compose.backup.yml --env-file ../prod/.env --env-file .env up -d db rs-init pbm-agent`.
3. Încarcă configurația și resincronizează lista de backup-uri din bucket-ul `montaro-backups`:
   `docker compose ... exec backup-scheduler sh -c 'sh /backup/render-config.sh > /tmp/c.yaml && pbm config --file /tmp/c.yaml && pbm config --force-resync'`
   (pornește întâi `backup-scheduler` dacă nu rulează).
4. Vezi backup-urile: `docker compose ... exec backup-scheduler pbm list`.
5. Restaurează cel mai recent backup și oplog-ul până la ultima felie arhivată:
   `docker compose ... exec backup-scheduler pbm restore --time=<ultima-felie-din-pbm-list> -w`.
   Pentru doar backup-ul complet: `pbm restore <nume-backup> -w`.
6. Utilizatorii și rolurile bazei de date nu se restaurează (rămân cei creați la pornire).
7. Pornește aplicația și verifică: `https://<API_DOMAIN>/api/v1/health` răspunde `200`, iar în `mongosh` numărul de
   documente din `users` și `trails` e cel așteptat.
8. Repornește `backup-scheduler` și verifică în `pbm status` că arhivarea continuă (PITR) e pornită.

## Restaurare la un moment dat

Folosește-o pentru o ștergere sau o modificare greșită (de exemplu o colecție ștearsă la ora 14:20). Alege un
moment cu puțin înainte de greșeală, în ultimele 7 zile.

1. Oprește aplicația (ca la restaurarea completă, pasul 1).
2. Verifică intervalul disponibil: `pbm status` (secțiunea `Currently running`/`PITR chunks`) sau `pbm list`.
   Momentul ales trebuie să fie în intervalul arhivat.
3. Rulează `pbm restore --time="2026-12-07T14:15:00" -w` (UTC). PBM alege singur ultimul backup complet de dinaintea
   momentului și reia oplog-ul până la el.
4. Verifică datele, apoi pornește aplicația.
5. Dacă nu ești sigur de moment, restaurează întâi într-un MongoDB temporar (vezi testul de restaurare) și
   compară; abia apoi restaurează în producție.

Un restore PBM înlocuiește conținutul colecțiilor din backup. Notează ce s-a pierdut între momentul ales și
incident: acele scrieri nu se mai recuperează.

## Testul de restaurare

`infra/backup/restore-test.sh` pornește un MongoDB și un agent PBM temporare, restaurează ultimul backup din
bucket, verifică numărul de utilizatori (`users`), de trasee (`trails`) și data ultimului import reușit
(`import_runs`), apoi șterge containerele. Ieșire nenulă la orice eșec (inclusiv când nu există backup).

```bash
BACKUP_ENV_FILE=infra/backup/.env MONGO_DB=montaro bash infra/backup/restore-test.sh
```

Workflow-ul `backup-restore-test.yml` îl rulează lunar pe staging prin SSH. La eșec, jobul pică și GitHub trimite
e-mailul standard al workflow-urilor eșuate. Secretele de depozit necesare: `STAGING_SSH_HOST`,
`STAGING_SSH_USER`, `STAGING_SSH_KEY`, `STAGING_SSH_KNOWN_HOSTS`, `STAGING_DEPLOY_DIR` (calea repo-ului pe
staging, cu `infra/backup/.env` completat). Fără ele jobul pică cu un mesaj clar, nu raportează succes.

Testul de integrare al scripturilor (`infra/backup/tests/test_restore.sh`, rulat și de
`tools/tests/test_backup_config.py` când Docker rulează) creează un backup într-un S3 local (RustFS) și îl
restaurează.

## Dacă ceva nu merge

- `pbm status` arată agenții și PITR; `docker compose logs backup-scheduler pbm-agent` arată sarcinile rulate.
- „backup-urile necriptate nu sunt permise”: lipsește sau are lungime greșită `BACKUP_ENCRYPTION_KEY`.
- După schimbarea parolei `pbm`, rulează din nou `rs-init` și repornește `pbm-agent`.
