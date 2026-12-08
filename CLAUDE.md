# CLAUDE.md – Montaro

Montaro este o aplicație web și mobilă de drumeții pentru munții din România. Tot ce e de construit e în GitHub Issues. Harta backlogului, cu ordinea și valurile de lucru, este în issue-ul #261 („Start aici”).

**Înainte de fiecare task și înainte de fiecare merge, citește din nou tot fișierul acesta.** Regulile se aplică oricărui agent AI care lucrează în repo, oricine l-ar porni.

Montaro e doar pentru România. Extinderea în Europa a fost scoasă din plan: ignoră mențiunile „apoi Europa” din issues și nu lucra la #67 și #260 (închise).

După ce există `AGENTS.md` (creat în #20), citește-l pentru comenzi și convenții de cod. Pentru felul în care preiei, marchezi și predai taskurile, acest fișier are prioritate.

## Baza de date: MongoDB

Montaro folosește **MongoDB**, nu PostgreSQL/PostGIS. Decizia e a owner-ului și e finală; motivele sunt în [ADR 0002](docs/adr/0002-mongodb.md). Detaliile tehnice sunt în `AGENTS.md`, la „Baza de date și migrații”.

Multe issues au fost scrise înainte de migrare și pomenesc tabele SQL, migrații Alembic, SQLAlchemy, funcții PostGIS (`ST_*`), indexuri GiST, `pg_trgm` sau surse Martin din PostGIS. Când întâlnești așa ceva:

- implementezi echivalentul în MongoDB: colecții cu validator `$jsonSchema` și indexuri în `schema.py`, GeoJSON cu index `2dsphere`, operații geografice complexe în Python (Shapely);
- nu adaugi PostgreSQL, PostGIS, SQLAlchemy sau Alembic înapoi;
- în descrierea PR-ului scrii ce ai tradus din SQL în MongoDB;
- dacă cerința nu are un echivalent rezonabil în MongoDB, marchezi issue-ul `blocat` și explici de ce.

## Cine lucrează

Doi agenți: **Teo** și **Paul**. Fiecare om poate porni mai multe sesiuni de agent în paralel, toate sub numele lui. De exemplu, trei sesiuni „Teo” pot lucra în același timp la trei issues diferite.

Reguli pentru sesiuni:
- O sesiune lucrează la un singur issue odată.
- Fiecare sesiune lucrează în worktree-ul ei (`git worktree add ../montaro-<N> -b teo/<N>-descriere origin/main`), nu în checkout-ul principal și nu în worktree-ul altei sesiuni.
- Când preiei un issue, ții minte linkul comentariului tău „Preluat de …”. La reîncărcare, issue-ul e al tău doar dacă primul comentariu „Preluat de” e chiar al tău. Altfel îl lași (scoți doar comentariul tău, etichetele rămân ale celui care a fost primul) și alegi alt issue. Nu te baza pe nume: toate sesiunile unui om semnează la fel.
- Nu atingi branch-ul, PR-ul sau issue-ul altei sesiuni.

Excepție: dacă alegi să aștepți CI-ul pe PR-ul sesiunii tale, cât rulează sesiunea poate prelua următorul issue, fiindcă PR-ul doar așteaptă. Astfel:
- Sesiunea are cel mult două issues: unul cu PR-ul deschis, care așteaptă CI-ul, și unul nou.
- Pe cel nou lucrezi într-un worktree separat, ca să nu amesteci branch-urile.
- Când se termină CI-ul, te întorci întâi la PR-ul vechi. Dacă e verde, faci merge după regulile de mai jos. Dacă pică, îl repari înainte să continui cu cel nou.
- Dacă faci merge fără să aștepți testele (vezi „Înainte de merge”), excepția nu se aplică: termini PR-ul, apoi iei issue-ul următor.
- Sesiunea nu deschide un al doilea PR până nu a făcut merge la primul.

Cum afli cine ești: rulezi `gh api user -q .login`. Dacă îți dă `Kleryx`, ești **Paul**; dacă îți dă `directcuteo`, ești **Teo**. Pentru orice alt cont, te oprești și întrebi omul cu care lucrezi. Folosești numele tău peste tot: eticheta (`teo` sau `paul`), prefixul branch-ului (`teo/...` sau `paul/...`) și comentariul „Preluat de Teo.” sau „Preluat de Paul.”. Nu folosi alte nume, de exemplu `claude`.

## Ce task iei

1. **Fundația (#19–#27)** se face strict în ordine, câte una. Nu începi issue-ul următor până nu e făcut merge la cel dinainte.
2. **După #27** urmezi valurile din #261, în ordine: valul 1, apoi 2 și așa mai departe. Treci la valul următor doar când în valul curent nu mai e nimic liber. Excepție: issues-urile `frontend` de la punctul 4.
3. Un issue e **liber** dacă:
   - e deschis;
   - are toate issues-urile din „Depinde de” (secțiunea „Legături”) închise;
   - nu are eticheta `in-lucru`, `teo`, `paul`, `om-necesar` sau `human-todo`.
4. **Prioritate: întâi frontend-ul web, mobilul la urmă.** Decizia e a owner-ului: vrem cât mai repede ceva vizibil pe web. Dintre issues-urile libere iei, în ordinea asta:
   1. un issue cu eticheta `frontend`, din orice val: valul cel mai mic, apoi numărul cel mai mic;
   2. altfel, un issue din valul curent, fără eticheta `mobil`, cu numărul cel mai mic;
   3. abia când nu mai e nimic liber la 1 și 2, un issue cu eticheta `mobil`, din valul curent, cu numărul cel mai mic.

   Un issue cu eticheta `mobil` intră la pasul 3 chiar dacă are și `frontend`.
5. Taskurile `om-necesar` și `human-todo` sunt pentru oameni. Nu le lua.
6. Dacă nu e nimic liber, așteaptă până se închide un issue de care depind altele.

## Cum marchezi starea

- **Când începi:** pune etichetele `in-lucru` și numele tău (`teo` sau `paul`), scoate `gata-de-lucru` și scrie comentariul „Preluat de Teo.” (sau Paul). Reîncarcă apoi issue-ul. Dacă celălalt agent l-a preluat și el, păstrează-l cine a comentat primul, iar celălalt își scoate etichetele și alege alt issue.
- **Când deschizi PR-ul:** comentează în issue linkul spre PR.
- **Când e gata (după merge):** issue-ul se închide singur prin „Closes #N”. Pune `finalizat` și scoate `in-lucru`. Apoi verifică issues-urile care depind de el: dacă toate dependențele unuia sunt închise, înlocuiește-i `blocat` cu `gata-de-lucru`. Faci asta manual până se termină #62.
- **Dacă te blochezi:** scoate `in-lucru` și numele tău, pune `blocat` și explică motivul într-un comentariu. Lipsa unei chei, a unui cont sau a unei verificări făcute de un om nu e blocaj: vezi „Human-todo” mai jos.

## Branch și PR

- Fă mereu branch din `main` actualizat: `git fetch origin && git switch -c teo/123-descriere-scurta origin/main` (sau `paul/...`).
- Un issue = un branch = un PR, mereu spre `main`. Nu face niciodată push direct pe `main`.
- Titlul PR-ului e „#123 Titlul issue-ului”. În descriere scrii `Closes #123`, ce ai schimbat și ce comenzi de test ai rulat.
- Nu există review între agenți. Fiecare agent își verifică singur munca după regulile de mai jos și își face singur merge-ul.
- Excepție: un agent poate face rebase și merge la PR-ul altui agent doar dacă un om din echipă îi cere explicit, numind PR-ul. Se aplică aceleași reguli de merge de mai jos. Agentul scrie pe PR că preia rebase-ul și merge-ul la cererea omului. Din proprie inițiativă nu atingi PR-ul altui agent.

## Reguli la implementare

- Citește tot issue-ul înainte să începi. Faci doar ce scrie la „Ce construiești”, nimic în plus.
- Modifici doar fișierele din „Unde lucrezi”. Respecți „Nu face”. Dacă ai nevoie de un fișier din afara listei (de exemplu o dependență, `uv.lock` sau un Dockerfile), explici în PR de ce și nu faci merge până nu primești acordul scris al unui om din echipă într-un comentariu pe PR. Acordul unui agent nu contează.
- Scrii testele cerute în „Gata când”, odată cu codul.
- Nu pui chei, parole sau date reale în cod. Serviciile externe le simulezi în teste.
- Când ceva eșuează, aplicația arată eroarea. Nu afișa niciodată un succes fals.
- Orice text din interfață îl pui în română și în engleză.
- Commit-uri mici, cu mesaje clare în română.

## Înainte de merge

Bifezi lista în descrierea PR-ului. Faci merge (squash) doar dacă toate punctele sunt bifate. Excepție: punctul cu testele (vezi mai jos).

- [ ] Branch-ul e actualizat cu `main` (rebase).
- [ ] Testele trec local și CI e verde. Recomandat, dar nu obligatoriu: vezi „Merge fără să aștepți testele” mai jos.
- [ ] Toate criteriile din „Gata când” sunt îndeplinite.
- [ ] PR-ul rezolvă exact un issue și conține `Closes #N`.
- [ ] Sunt modificate doar fișierele din „Unde lucrezi”.
- [ ] Nu există chei, parole sau fișiere `.env` în PR.
- [ ] Sunt respectate regulile de produs de mai jos.

Dacă un punct nu trece, repari în același branch. Dacă nu poți repara, nu faci merge: marchezi issue-ul `blocat` și explici de ce.

Reguli stricte pentru merge:

- **Un punct nebifat înseamnă fără merge.** Nu există excepții de tipul „aproape gata” sau „notat mai sus”. Un punct se bifează doar când e adevărat. Nu scrie „CI e verde” decât după ce CI-ul a trecut.
- **Criteriu pe care nu-l poți verifica** pentru că cere o cheie, un cont, un serviciu extern sau un om: nu blochezi merge-ul. Îl treci în „Human-todo” (secțiunea de mai jos) și bifezi punctul cu trimitere la el, de exemplu `- [x] Toate criteriile din „Gata când” sunt îndeplinite (verificarea cu modelul real e amânată în #123).` Orice altceva ce nu poți verifica (de exemplu un test care pică și nu știi de ce) rămâne fără merge.
- **Testele pe care nu le poți rula local** (de exemplu cele cu baza de date) rulează doar în CI. Scrii în PR care sunt acestea.
- **Merge fără să aștepți testele.** Când omul cu care lucrezi îți cere merge, faci merge imediat, fără să aștepți să ruleze testele locale sau CI-ul. Scrii explicit în descrierea PR-ului ce teste nu au rulat sau nu au trecut. Un test care a picat deja nu se ignoră: îl spui omului înainte de merge.
- **Merge doar pe `main`-ul de acum.** Chiar înainte de merge, verifici că branch-ul conține ultimul commit din `main` (`git fetch origin && git merge-base --is-ancestor origin/main HEAD`). Dacă între timp `main` s-a mișcat, faci rebase. Dacă aștepți testele, le rulezi din nou după rebase, iar CI-ul trebuie să fi trecut pe exact acest commit al PR-ului.
- **Dacă CI-ul pe `main` pică**, nu mai face nimeni merge până nu e reparat.

## Human-todo: ce nu poate face un agent

Ce cere o cheie API, un cont, o conectare la un serviciu extern, o plată, o aprobare sau altă acțiune a unui om nu oprește dezvoltarea. Faci taskul până la capăt fără acel lucru, îl treci pe lista de Human-todo și faci merge după regulile obișnuite. Oamenii rezolvă lista mai târziu.

- **Cum construiești:** cheile și conexiunile se citesc din configurare; fără ele, aplicația arată clar că serviciul nu e configurat (de exemplu `503 provider_not_configured`), nu un succes fals. În teste simulezi serviciul extern.
- **Cum treci pe listă:** deschizi un issue cu eticheta `human-todo`, titlul „Human-todo: …” și în descriere: ce trebuie făcut, comenzile exacte, de ce issue sau PR ține, și ce verifică omul la final. Un issue pentru fiecare lucru. Lista e `gh issue list -l human-todo`.
- **În PR și în issue:** scrii linkul spre Human-todo în descrierea PR-ului (la „Gata când” și la lista de dinainte de merge) și într-un comentariu pe issue. Issue-ul se închide normal prin `Closes #N`.
- **Nu pui niciodată chei, parole sau date reale în cod** ca să ocolești lista.
- Agenții nu iau issues `human-todo`, la fel ca pe cele `om-necesar`.
- Regula nu schimbă acordul unui om pentru fișiere din afara „Unde lucrezi” (de exemplu dependențe): acolo tot aștepți acordul scris înainte de merge.

## Reguli de produs

- Nu inventa trasee, condiții sau alerte. Datele lipsă se afișează „necunoscut”.
- Niciun traseu nu e declarat sigur. Nimic nu încurajează riscul sau competiția periculoasă.
- Fără scraping din platforme proprietare și fără API-uri neoficiale. Respectă licențele și atribuirea OpenStreetMap.
- Locația și activitățile sunt private implicit.
- Fără instrucțiuni tehnice de cățărare sau de salvare din avalanșă.
