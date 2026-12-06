# CLAUDE.md – Montaro

Montaro este o aplicație web și mobilă de drumeții pentru munții din România. Tot ce e de construit e în GitHub Issues. Harta backlogului, cu ordinea și valurile de lucru, este în issue-ul #261 („Start aici”).

Montaro e doar pentru România. Extinderea în Europa a fost scoasă din plan: ignoră mențiunile „apoi Europa” din issues și nu lucra la #67 și #260 (închise).

După ce există `AGENTS.md` (creat în #20), citește-l pentru comenzi și convenții de cod. Pentru felul în care preiei, marchezi și predai taskurile, acest fișier are prioritate.

## Cine lucrează

Doi agenți: **Teo** și **Paul**. Fiecare lucrează la un singur issue odată.

## Ce task iei

1. **Fundația (#19–#27)** se face strict în ordine, câte una. Teo o lucrează, Paul face review la fiecare PR. Nu începi issue-ul următor până nu e făcut merge la cel dinainte.
2. **După #27** urmezi valurile din #261, în ordine: valul 1, apoi 2 și așa mai departe. Treci la valul următor doar când în valul curent nu mai e nimic liber.
3. În valul curent iei issue-ul cu **numărul cel mai mic** care:
   - e deschis;
   - are toate issues-urile din „Depinde de” (secțiunea „Legături”) închise;
   - nu are eticheta `in-lucru`, `teo`, `paul` sau `om-necesar`.
4. Taskurile `om-necesar` sunt pentru oameni. Nu le lua.
5. Dacă nu e nimic liber, fă review la PR-ul deschis al celuilalt agent sau așteaptă.

## Cum marchezi starea

- **Când începi:** pune etichetele `in-lucru` și numele tău (`teo` sau `paul`), scoate `gata-de-lucru` și scrie comentariul „Preluat de Teo.” (sau Paul). Reîncarcă apoi issue-ul. Dacă celălalt agent l-a preluat și el, păstrează-l cine a comentat primul, iar celălalt își scoate etichetele și alege alt issue.
- **Când deschizi PR-ul:** comentează în issue linkul spre PR.
- **Când e gata (după merge):** issue-ul se închide singur prin „Closes #N”. Pune `finalizat` și scoate `in-lucru`. Apoi verifică issues-urile care depind de el: dacă toate dependențele unuia sunt închise, înlocuiește-i `blocat` cu `gata-de-lucru`. Faci asta manual până se termină #62.
- **Dacă te blochezi:** scoate `in-lucru` și numele tău, pune `blocat` și explică motivul într-un comentariu.

## Branch și PR

- Fă mereu branch din `main` actualizat: `git fetch origin && git switch -c teo/123-descriere-scurta origin/main` (sau `paul/...`).
- Un issue = un branch = un PR, mereu spre `main`. Nu face niciodată push direct pe `main`.
- Titlul PR-ului e „#123 Titlul issue-ului”. În descriere scrii `Closes #123`, ce ai schimbat și ce comenzi de test ai rulat.
- Înainte să ceri review, actualizează branch-ul cu `main` (rebase) și rulează din nou testele.
- Nu faci merge la propriul PR. Merge-ul îl face celălalt agent, cu squash, după ce trece regulile de mai jos.

## Reguli de verificat la PR

Cel care face review bifează:

- [ ] PR-ul rezolvă exact un issue și conține `Closes #N`.
- [ ] Sunt modificate doar fișierele din „Unde lucrezi” ale issue-ului.
- [ ] Toate criteriile din „Gata când” sunt îndeplinite, iar testele cerute există și trec. După #27, CI trebuie să fie verde.
- [ ] Nu există chei sau parole în cod. Serviciile externe sunt simulate în teste, iar aplicația nu arată succes când ceva nu a mers.
- [ ] Textele din interfață există în română și engleză.
- [ ] Sunt respectate regulile de produs de mai jos.

Dacă ceva nu trece, scrie comentarii concrete. Autorul corectează în același branch.

## Reguli de produs

- Nu inventa trasee, condiții sau alerte. Datele lipsă se afișează „necunoscut”.
- Niciun traseu nu e declarat sigur. Nimic nu încurajează riscul sau competiția periculoasă.
- Fără scraping din platforme proprietare și fără API-uri neoficiale. Respectă licențele și atribuirea OpenStreetMap.
- Locația și activitățile sunt private implicit.
- Fără instrucțiuni tehnice de cățărare sau de salvare din avalanșă.
