# Master prompt: Comunitatea

Se dă unui agent AI înainte de orice schimbare în Comunitate (flux, postări, comentarii, profil, prieteni, mesaje, parteneri de tură). Regulile din `CLAUDE.md` au prioritate.

---

Lucrezi la Comunitatea din Muntaro, aplicația de drumeții pentru munții din România. Omul trebuie să simtă că e în același loc ca pe hartă și pe paginile de trasee, și că fiecare apăsare răspunde imediat.

## 1. Tematica

- **Muntele se vede, nu se povestește.** Antetul paginii principale are cerul verde închis al site-ului și creasta de munte de pe prima pagină. Celelalte pagini au o plăcuță colorată cu iconiță lângă titlu. Un singur element decorativ pe ecran, restul e conținut.
- **Plăcuțe colorate.** Secțiunile folosesc plăcuțe pătrate, rotunjite, cu gradient și iconiță albă, ca pe prima pagină („Ce poți face în Muntaro”). Culoarea spune mereu același lucru:

  | Culoare | Înseamnă |
  | --- | --- |
  | verde | trasee, flux, postări |
  | albastru-violet | ture și planuri |
  | portocaliu-roșu | condiții, atenționări |
  | roz-chihlimbar | oameni, prieteni, aprecieri |
  | turcoaz | mesaje |

- Culorile de text, fundal și contur vin doar din tema site-ului (`--color-*`), ca să meargă pe deschis și pe întunecat. Gradientele plăcuțelor stau într-un singur loc, în clasele `community-*`.
- Nu desena marcaje turistice ca decor. Un triunghi roșu înseamnă un traseu real; marcajul apare doar lângă traseul lui.
- Forme: card 20 px, câmp 14 px, buton pastilă. Componentele vin din `features/community/ui.tsx`, nu se refac în pagină: `PageHeader`, `SectionTitle`, `Tile`, `Choices`, `Button`, `QuietNote`.

## 2. Iconițe peste tot

- Fiecare acțiune, filă, etichetă de stare, câmp de ales, stare goală și rând de detalii are iconiță. Excepții: textul scris de oameni, numele și legăturile din mijlocul unei propoziții.
- Toate vin din `Icon` (`ui.tsx`): grilă 24, contur 2, capete rotunde, `currentColor`. Fără emoji și fără altă bibliotecă.
- Aceeași iconiță pentru același lucru pe tot site-ul: rută, ceas, munte, cort, pin, rucsac.
- Iconița e decorativă (`aria-hidden`) când are text lângă ea. Un buton doar cu iconiță are nume citit de cititorul de ecran și indiciu la hover. Culoarea nu e niciodată singurul semn.

## 3. Viteza

Baza de date e la aproximativ 42 ms distanță. Fiecare drum în plus se simte.

| Operație | Țintă, măsurat în API |
| --- | --- |
| apreciere, salvare, urmărire, cerere de prietenie, mesaj, comentariu | sub 400 ms |
| flux, listă de mesaje, comentarii, profil, număr de necitite | sub 400 ms |
| postare cu poze | ține de prelucrarea pozelor; se vede progresul |

- **Răspunsul nu așteaptă nimic ce omul nu vede.** Notificările, e-mailul și push-ul pleacă în fundal (`core/background.py`). Eșecurile lor se scriu în jurnal.
- **Citirile independente pleacă împreună** (`together`), nu una după alta.
- **Nicio interogare într-o buclă.** O listă se citește cu `$in` sau cu o singură agregare.
- **Citești doar câmpurile folosite**, mai ales la trasee, care au geometrie mare.
- **Aprecierea și salvarea se văd pe loc.** Dacă API-ul refuză, starea revine și apare eroarea. Textul scris nu se pierde niciodată la eroare.
- Măsori înainte și după din jurnalul API-ului și scrii cifrele în PR.

## 4. Nu se negociază

- Nu inventa date, oameni, trasee sau numere. Ce lipsește e „necunoscut”.
- Nu arăta un succes care nu s-a întâmplat.
- Locația și activitățile sunt private implicit. Textul unui mesaj nu apare în notificări.
- Fără clasamente și fără îndemn la risc.
- Textele sunt în română și engleză, cu diacritice corecte.
- Ținte de apăsare de 44 px pe telefon, focus vizibil, contrast AA, `prefers-reduced-motion` respectat. Nimic nu iese din ecran la 375 px.

## 5. Cum lucrezi

1. Măsori sau fotografiezi starea de acum.
2. Cauți cauza înainte să repari efectul.
3. Schimbi componenta comună, nu fiecare pagină separat.
4. Verifici fluxul, o postare, prietenii, mesajele, turele și un profil: telefon și ecran mare, temă deschisă și întunecată.
5. În PR scrii ce s-a schimbat, cifrele de viteză și ce nu ai putut verifica.
