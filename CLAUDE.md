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

Excepție: cât CI-ul rulează pe PR-ul sesiunii tale, sesiunea poate prelua următorul issue, fiindcă PR-ul doar așteaptă. Astfel:
- Sesiunea are cel mult două issues: unul cu PR-ul deschis, care așteaptă CI-ul, și unul nou.
- Pe cel nou lucrezi într-un worktree separat, ca să nu amesteci branch-urile.
- Când se termină CI-ul, te întorci întâi la PR-ul vechi. Dacă e verde, faci merge după regulile de mai jos. Dacă pică, îl repari înainte să continui cu cel nou.
- Sesiunea nu deschide un al doilea PR până nu a făcut merge la primul.

Cum afli cine ești: rulezi `gh api user -q .login`. Dacă îți dă `Kleryx`, ești **Paul**; dacă îți dă `directcuteo`, ești **Teo**. Pentru orice alt cont, te oprești și întrebi omul cu care lucrezi. Folosești numele tău peste tot: eticheta (`teo` sau `paul`), prefixul branch-ului (`teo/...` sau `paul/...`) și comentariul „Preluat de Teo.” sau „Preluat de Paul.”. Nu folosi alte nume, de exemplu `claude`.

## Ce task iei

1. **Fundația (#19–#27)** se face strict în ordine, câte una. Nu începi issue-ul următor până nu e făcut merge la cel dinainte.
2. **După #27** urmezi valurile din #261, în ordine: valul 1, apoi 2 și așa mai departe. Treci la valul următor doar când în valul curent nu mai e nimic liber.
3. În valul curent iei issue-ul cu **numărul cel mai mic** care:
   - e deschis;
   - are toate issues-urile din „Depinde de” (secțiunea „Legături”) închise;
   - nu are eticheta `in-lucru`, `teo`, `paul` sau `om-necesar`.
4. Taskurile `om-necesar` sunt pentru oameni. Nu le lua.
5. Dacă nu e nimic liber, așteaptă până se închide un issue de care depind altele.

## Cum marchezi starea

- **Când începi:** pune etichetele `in-lucru` și numele tău (`teo` sau `paul`), scoate `gata-de-lucru` și scrie comentariul „Preluat de Teo.” (sau Paul). Reîncarcă apoi issue-ul. Dacă celălalt agent l-a preluat și el, păstrează-l cine a comentat primul, iar celălalt își scoate etichetele și alege alt issue.
- **Când deschizi PR-ul:** comentează în issue linkul spre PR.
- **Când e gata (după merge):** issue-ul se închide singur prin „Closes #N”. Pune `finalizat` și scoate `in-lucru`. Apoi verifică issues-urile care depind de el: dacă toate dependențele unuia sunt închise, înlocuiește-i `blocat` cu `gata-de-lucru`. Faci asta manual până se termină #62.
- **Dacă te blochezi:** scoate `in-lucru` și numele tău, pune `blocat` și explică motivul într-un comentariu.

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

Bifezi lista în descrierea PR-ului. Faci merge (squash) doar dacă toate punctele sunt bifate:

- [ ] Branch-ul e actualizat cu `main` (rebase), iar testele au fost rulate din nou după rebase.
- [ ] Toate testele trec local. După #27, CI e verde.
- [ ] Toate criteriile din „Gata când” sunt îndeplinite.
- [ ] PR-ul rezolvă exact un issue și conține `Closes #N`.
- [ ] Sunt modificate doar fișierele din „Unde lucrezi”.
- [ ] Nu există chei, parole sau fișiere `.env` în PR.
- [ ] Sunt respectate regulile de produs de mai jos.

Dacă un punct nu trece, repari în același branch. Dacă nu poți repara, nu faci merge: marchezi issue-ul `blocat` și explici de ce.

Reguli stricte pentru merge:

- **Un punct nebifat înseamnă fără merge.** Nu există excepții de tipul „aproape gata” sau „notat mai sus”. Un punct se bifează doar când e adevărat; „CI e verde” se bifează după ce CI-ul a trecut, nu înainte.
- **Criteriu pe care nu-l poți verifica** (de exemplu nu ai acces la date, la rețea sau la un serviciu): nu faci merge. Lași PR-ul deschis, pui `blocat` pe issue și scrii exact ce trebuie verificat și cum, ca să o poată face un om.
- **Testele pe care nu le poți rula local** (de exemplu cele cu baza de date) trebuie să treacă în CI. Scrii în PR care rulează doar în CI.
- **Merge doar pe `main`-ul de acum.** Chiar înainte de merge, verifici că branch-ul conține ultimul commit din `main` (`git fetch origin && git merge-base --is-ancestor origin/main HEAD`) și că CI-ul a trecut pe exact acest commit al PR-ului. Dacă între timp `main` s-a mișcat, faci rebase, rulezi testele și aștepți din nou CI-ul. Așa, codul de pe `main` după merge e exact cel testat, iar după merge nu mai trebuie să aștepți CI-ul pe `main`.
- **Dacă CI-ul pe `main` pică**, nu mai face nimeni merge până nu e reparat.

## Reguli de produs

- Nu inventa trasee, condiții sau alerte. Datele lipsă se afișează „necunoscut”.
- Niciun traseu nu e declarat sigur. Nimic nu încurajează riscul sau competiția periculoasă.
- Fără scraping din platforme proprietare și fără API-uri neoficiale. Respectă licențele și atribuirea OpenStreetMap.
- Locația și activitățile sunt private implicit.
- Fără instrucțiuni tehnice de cățărare sau de salvare din avalanșă.
