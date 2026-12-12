# Mersul trenurilor: date deschise pentru România

> **Funcția a fost scoasă (12 decembrie 2026).** Decizia owner-ului (#887): Montaro nu mai oferă nimic legat de trenuri, pentru că mersul trenurilor din România nu e suficient de clar și de sigur ca oamenii să se bazeze pe el. Documentul rămâne doar ca istoric al cercetării; nu mai e un plan de implementare.

Cercetare pentru #33, făcută pe 7 decembrie 2026. Pe baza ei se scrie importul din #196.

**Pe scurt.** Mersul trenurilor de călători e publicat anual pe data.gov.ro de **Informatică Feroviară S.A.**, filială a CFR S.A. Există un fișier XML per operator și per an de mers. Nu există un feed GTFS oficial. Fișierele nu au coordonate pentru stații, așa că stațiile trebuie potrivite cu OpenStreetMap. Recomandăm importul direct din XML-ul oficial.

## Surse

Toate seturile sunt publicate de organizația [SC Informatica Feroviară SA](https://data.gov.ro/organization/sc-informatica-feroviara-sa). Fiecare set are câte o resursă XML pe an de mers (2015–2016 … 2025–2026).

| Operator | Set de date | Ultima resursă verificată |
| --- | --- | --- |
| SNTFC „CFR Călători” S.A. | [mers-tren-sntfc-cfr-calatori-s-a](https://data.gov.ro/dataset/mers-tren-sntfc-cfr-calatori-s-a) | [2025–2026, 11,9 MB](https://data.gov.ro/dataset/mers-tren-sntfc-cfr-calatori-s-a/resource/0f67143e-bb88-4a06-8e7a-b35b1eb91329) (`trenuri-2025-2026_sntfc.xml`) |
| Regio Călători | [regiocalatori](https://data.gov.ro/dataset/regiocalatori) | 2025–2026 (2024–2025: [1,9 MB](https://data.gov.ro/ro/dataset/regiocalatori/resource/b752e8bb-2701-4214-ba51-4a7948b2e217)) |
| Interregional Călători | [mers-tren-interregional-calatori](https://data.gov.ro/dataset/mers-tren-interregional-calatori) | [2025–2026, 1,9 MB](https://data.gov.ro/dataset/mers-tren-interregional-calatori/resource/1a083cf5-d37c-4618-aeb8-3f1ba0dd22dc) |
| Transferoviar Călători | [mers-tren-transferoviar-calatori-s-r-l](https://data.gov.ro/dataset/mers-tren-transferoviar-calatori-s-r-l) | 2024–2025 |
| Astra Trans Carpatic | [astra_trans_carpatic](https://data.gov.ro/dataset/astra_trans_carpatic) | 2026–2027 (setul a fost actualizat pe 2 decembrie 2026, conform [data.europa.eu](https://data.europa.eu/data/datasets/1d057a43-3eaa-4fed-a349-4106f3ad0e49?locale=en)) |
| Softrans | [mers-tren-softrans-s-r-l](https://data.gov.ro/dataset/mers-tren-softrans-s-r-l) | [2024–2025, 178 KB](https://data.gov.ro/ro/dataset/mers-tren-softrans-s-r-l/resource/6c253786-b312-4d35-ad68-101a2b0b2858) |
| Ferotrafic – TFI | [mers-tren-2024-2025-ferotrafic-tfi](https://data.gov.ro/dataset/mers-tren-2024-2025-ferotrafic-tfi) | [2025–2026, 360 KB](https://data.gov.ro/dataset/mers-tren-2024-2025-ferotrafic-tfi/resource/6f986175-fab4-4b2b-a57c-f04094ee9cfd) |
| Calea Ferată din Moldova | listat în [pagina organizației](https://data.gov.ro/organization/sc-informatica-feroviara-sa) | necunoscut |
| Regiotrans Brașov (operator vechi, azi Regio Călători) | listat în [pagina organizației](https://data.gov.ro/organization/sc-informatica-feroviara-sa) | istoric |

**Frecvența actualizării.** O dată pe an, la schimbarea mersului. Mersul 2025–2026 e valabil între 14 decembrie 2025 și 12 decembrie 2026, conform [anunțului CFR Călători](https://www.cfrcalatori.ro/en/comunicate/shift-to-the-new-2025-2026-timetable/). Resursele noi apar de obicei cu câteva zile înainte (8–9 decembrie în 2024 și 2025). Un an nou se adaugă ca resursă nouă în același set; anii vechi rămân publicați.

**Ce nu sunt.** Descrierea resurselor spune explicit că datele sunt cele stabilite la planificarea anuală, adică date statice de referință, nu informații despre circulația efectivă (întârzieri, anulări, modificări din timpul anului).

**Verificare.** Portalul data.gov.ro nu a putut fi accesat direct din mediul de lucru (nici paginile, nici API-ul CKAN). Linkurile, licențele și mărimile de mai sus vin din paginile publice ale resurselor, indexate de motoarele de căutare, și din copia data.europa.eu. Înainte de #196, cine are acces trebuie să descarce fișierul curent și să confirme capitolul „Format” pe el. Lista de verificat e la „Riscuri”.

### GTFS

Nu există un feed GTFS oficial pentru trenurile din România. Nici CFR Călători, nici Informatică Feroviară, nici portalul data.gov.ro nu publică GTFS. Există doar conversii neoficiale ale acelorași fișiere XML, de exemplu [Mobility Database mdb-3236](https://mobilitydatabase.org/feeds/gtfs/mdb-3236) („Romanian Railway Operators”), sau scriptul mai vechi [data.gov.ro-gtfs-exporter](https://github.com/vasile/data.gov.ro-gtfs-exporter).

Comparație cu XML-ul:

- Conversiile aduc două lucruri în plus: coordonatele stațiilor (luate din OSM sau din alte surse) și un format standard.
- Ca date, nu conțin nimic în plus: sunt o derivare a XML-ului, întreținută de terți, fără garanție că urmează schimbarea anuală.
- Concluzie: Montaro folosește XML-ul oficial și face singur potrivirea cu OSM (vezi „Recomandare”).

## Licență

Licența declarată pe fiecare resursă, citată exact din câmpul „Licență” al paginii resursei:

| Set de date | Licență |
| --- | --- |
| SNTFC „CFR Călători” | `OGL-ROU-1.0` |
| Regio Călători | `OGL-ROU-1.0` |
| Interregional Călători | `OGL-ROU-1.0` |
| Softrans | `OGL-ROU-1.0` |
| Astra Trans Carpatic | `OGL-ROU-1.0` |
| Transferoviar Călători | `OGL-ROU-1.0` (de confirmat pe resursa curentă) |
| Ferotrafic – TFI | `Creative Commons Attribution 4.0` |
| Calea Ferată din Moldova | necunoscut |

**OGL-ROU-1.0** este „Licența pentru o Guvernare Deschisă”, versiunea 1.0. Textul integral e în [OGL-ROU-1.0.pdf](https://data.gov.ro/base/images/logoinst/OGL-ROU-1.0.pdf), cu o copie la [ANAF](https://static.anaf.ro/static/copyright/OGLROU10_14032016.pdf). Ce prevede:

- Permite copierea, publicarea, distribuirea și adaptarea informației, inclusiv în scop comercial.
- Cere menționarea sursei cu textul indicat de licențiator. Dacă licențiatorul nu indică un text, se afișează mesajul: „Conține informații publice în baza Licenței pentru Guvernare Deschisa v1.0”.
- Nu permite sugerarea unui statut oficial sau a unei relații privilegiate cu instituția publică.
- Nu permite prezentarea înșelătoare a informației.

**Creative Commons Attribution 4.0** (doar Ferotrafic) cere atribuirea autorului și un link spre licență.

**Pentru Montaro:**

- Redistribuirea unui extras e permisă de ambele licențe.
- Fixture-ul din repo e totuși sintetic, pentru că fișierul real nu a putut fi descărcat din mediul de lucru (vezi „Surse”).
- Atribuirea în aplicație propusă: „Mersul trenurilor: Informatică Feroviară, data.gov.ro. Conține informații publice în baza Licenței pentru Guvernare Deschisa v1.0.” Pentru trenurile Ferotrafic se adaugă „CC BY 4.0”.
- Interfața arată mersul ca „orar planificat”, nu ca circulație în timp real.

## Format

Un fișier XML UTF-8 per operator și per an. Formatul face referire la schema `trnIfSchema_v4.xsd`, care nu e publicată lângă date. Descrierea de mai jos e reconstruită din fișiere și din parserele publice care le citesc:

- [cfr-xml-to-sql](https://github.com/dancojocaru2000/cfr-xml-to-sql);
- [data.gov.ro-gtfs-exporter](https://github.com/vasile/data.gov.ro-gtfs-exporter);
- [trainsheet](https://github.com/0kweather/trainsheet);
- serverul MCP [romania-trains](https://github.com/foreverworks/mcps).

Fixture-ul `pipelines/tests/fixtures/transit/mers-tren-sintetic.xml` folosește exact elementele și atributele de mai jos.

### Arbore

```text
XmlIf
└── XmlMts
    └── Mt                                antet: perioada de valabilitate
        └── Trenuri
            └── Tren  (×N)                un tren (o cursă cu număr)
                ├── Trase
                │   └── Trasa  (×1..n)    o variantă de parcurs
                │       └── ElementTrasa (×n)   un tronson între două stații consecutive
                └── RestrictiiTren        (opțional)
                    └── CalendarTren (×n) intervale de circulație
```

### `Mt`

| Atribut | Tip | Sens |
| --- | --- | --- |
| `MtValabilDeLa` | dată `AAAALLZZ` | prima zi a mersului (ex. `20261213`) |
| `MtValabilPinaLa` | dată `AAAALLZZ` | ultima zi a mersului |
| `DataExport` | dată `AAAALLZZ` | data exportului |

### `Tren`

| Atribut | Folosit de Montaro | Sens |
| --- | --- | --- |
| `Numar` | da | numărul trenului. Șir de caractere; poate avea sufixe, deci nu îl tratăm ca număr. |
| `CategorieTren` | da | categoria: `R` (Regio), `IR` (InterRegio), `IC` și altele |
| `Operator` | da | codul numeric al operatorului |
| `Proprietar`, `Rang`, `Servicii`, `Putere`, `KmCum`, `Lungime`, `Tonaj` | nu | date tehnice sau comerciale. `KmCum` e distanța totală, în metri. |

### `Trasa`

| Atribut | Sens |
| --- | --- |
| `Id` | identificatorul variantei, întreg |
| `Tip` | tipul variantei (semnificația valorilor e necunoscută) |
| `CodStatieInitiala`, `CodStatieFinala` | codul primei și al ultimei stații |

Un tren poate avea mai multe `Trasa`. Parserele publice citesc doar prima, ca să nu amestece parcursuri diferite. Montaro face la fel, iar celelalte variante apar în raportul importului.

### `ElementTrasa`

Fiecare element e un **tronson** între două stații consecutive, nu o oprire. Opririle se obțin din tronsoane, sortate după `Secventa`.

| Atribut | Tip | Sens |
| --- | --- | --- |
| `Secventa` | întreg | ordinea tronsonului în trasă |
| `CodStaOrigine`, `DenStaOrigine` | cod, text | stația de plecare a tronsonului |
| `CodStaDest`, `DenStaDestinatie` | cod, text | stația de sosire a tronsonului (= originea tronsonului următor) |
| `OraP` | secunde de la miezul nopții | ora de **plecare** din `CodStaOrigine` |
| `OraS` | secunde de la miezul nopții | ora de **sosire** în `CodStaDest` |
| `StationareSecunde` | secunde | cât stă trenul în stația de origine a tronsonului |
| `TipOprire` | `C`, `A`, `N`, `T` | ce face trenul în stația de origine. `C`: oprire pentru călători. `A`: oprire mai lungă, tot pentru călători. `N`: trece fără oprire. `T`: oprire tehnică, fără călători. |
| `Km` | metri | lungimea tronsonului (`12000` = 12 km) |
| `Rci`, `Rco`, `Restrictie`, `Ajustari` | întreg | sens necunoscut; nu le folosim |
| `Lungime`, `Tonaj`, `VitezaLivret` | întreg | date tehnice; nu le folosim |

**Ore.** Orele sunt în intervalul 0–86 399, fără zi. Un tren care trece de miezul nopții are, pe un tronson, `OraS` < `OraP`. Pentru a ține orele în ordine, se adaugă 86 400 la fiecare oră mai mică decât precedenta. Valoarea `-1` a fost semnalată în fișiere mai vechi și înseamnă „fără oră”.

**Opriri.** Prima oprire e originea primului tronson. Fiecare stație intermediară e destinația tronsonului `k` și originea tronsonului `k+1`. Sosirea în ea e `OraS` din tronsonul `k`, iar plecarea e `OraP` din tronsonul `k+1`. Ultima oprire e destinația ultimului tronson. O stație intermediară e oprire pentru călători doar dacă tronsonul `k+1` are `TipOprire` `C` sau `A`.

**Coduri de stație.** Sunt coduri numerice CFR, de 5 cifre în exemplele văzute. Nu e confirmat că sunt coduri UIC, așa că nu ne bazăm pe o potrivire după cod cu `uic_ref` din OSM. Un parser public acceptă doar coduri numerice; parserul nostru raportează orice cod nenumeric în loc să-l ignore.

**Coordonate.** Fișierele **nu au coordonate** pentru stații. Stațiile se identifică doar prin cod și nume.

### `CalendarTren`

Lipsa `RestrictiiTren` înseamnă că trenul circulă în fiecare zi a perioadei `Mt`.

| Atribut | Tip | Sens |
| --- | --- | --- |
| `Tip` | text | `Da`: trenul circulă în interval. Orice altă valoare (în fixture `Nu`) e un interval de excludere. Lipsa atributului înseamnă `Da`. |
| `DeLa`, `PinaLa` | dată `AAAALLZZ` | intervalul, inclusiv capetele |
| `Zile` | întreg, mască de biți | zilele săptămânii: bit 0 = luni … bit 6 = duminică. Exemple: `31` = luni–vineri, `96` = sâmbătă și duminică, `127` = zilnic. Biții de peste 6 (7, 8, 9, 14 observați) nu sunt zile și se ignoră. |

Datele de circulație ale unui tren se calculează astfel:

1. Se iau zilele din intervalele `Da` care se potrivesc cu masca `Zile`.
2. Se scad zilele intervalelor de excludere.
3. Rezultatul se limitează la perioada din `Mt`.

Sărbătorile apar ca goluri între intervale, nu ca listă separată.

## Mapare

Modelul ținta e cel din #196, tradus în MongoDB conform ADR 0002. Colecțiile și indexurile ajung în `schema.py` în #196. Aici e doar propunerea.

| Montaro | Sursa din XML |
| --- | --- |
| `transit_stations._id` | generat |
| `transit_stations.code` (unic) | `CodStaOrigine` / `CodStaDest`, ca text |
| `transit_stations.name` | `DenStaOrigine` / `DenStaDestinatie`; prima apariție, iar variantele diferite de scriere ajung în raport |
| `transit_stations.name_normalized` | numele fără diacritice, cu litere mici; prefixe ca „Hm.” sau „h.” păstrate pentru potrivire |
| `transit_stations.geom` | **nu există în XML**. Vine din potrivirea cu POI-ul OSM `railway=station` / `railway=halt`; altfel `null`, iar în interfață „necunoscut”. |
| `transit_trips.operator` | `Tren@Operator` și numele operatorului din titlul setului de date |
| `transit_trips.train_number` | `Tren@Numar` (text) |
| `transit_trips.category` | `Tren@CategorieTren` |
| `transit_trips.valid_from` / `valid_until` | `Mt@MtValabilDeLa` / `Mt@MtValabilPinaLa` |
| `transit_trips.service_days` | lista datelor calculată din `CalendarTren` (vezi „Format”). Se stochează ca listă de date sau ca intervale plus mască; alegerea se face în #196. |
| `transit_trips.stop_times[]` (subdocumente: `station_id`, `seq`, `arrival_s`, `departure_s`) | opririle cu `TipOprire` `C`/`A`, plus prima și ultima stație. Orele sunt normalizate peste miezul nopții, deci pot depăși 86 400. |
| `import_runs` cu `kind = "transit"` | un import per fișier; sursa, data exportului și suma de control a fișierului |

Opririle intră ca subdocumente în cursă, în loc de colecția separată `transit_stop_times` din #196. Așa se citesc într-o singură interogare. O cursă are cel mult câteva zeci de opriri.

## Riscuri

- **Schema nepublicată.** `trnIfSchema_v4.xsd` nu e lângă date, iar sensul unor atribute (`Rci`, `Rco`, `Restrictie`, `Ajustari`, `Trasa@Tip`) e necunoscut. Parserul din #196 trebuie să eșueze explicit când lipsește un atribut folosit de noi, nu să ghicească.
- **Codificarea `Zile`.** Parserele recente (2026) citesc bitul 0 ca luni. Un script din 2015 citea săptămâna începând cu sâmbăta. Trebuie verificat pe fișierul curent: un tren cunoscut, de exemplu unul de weekend, trebuie să iasă cu zilele corecte.
- **Valorile `CalendarTren@Tip`.** Am confirmat doar `Da`. Valoarea pentru excludere (`Nu` în fixture) trebuie confirmată pe fișierul real.
- **Fără coordonate.** Potrivirea pe nume cu OSM poate greși la stații cu nume repetate (Halta X / Stația X) sau scrise diferit. Stațiile ambigue rămân nepotrivite, iar Montaro nu ghicește coordonate.
- **Licențe diferite.** Ferotrafic folosește CC BY 4.0, ceilalți OGL-ROU-1.0. Atribuirea trebuie făcută per operator, iar licența se verifică la fiecare an nou.
- **Doar orar planificat.** Datele nu acoperă întârzieri, anulări sau închideri de linie din timpul anului. De exemplu, linia Cluj-Napoca–Oradea a rămas deservită de autobuze în timpul lucrărilor ([Capital, noiembrie 2026](https://www.capital.ro/1710196.html)). Interfața trebuie să spună clar că e orarul planificat și să trimită la sursa oficială.
- **Disponibilitatea portalului.** data.gov.ro nu a răspuns din mediul nostru. Importul trebuie să poată rula pe un fișier descărcat manual (`--file`), iar descărcarea automată e un pas separat, cu reîncercări și erori clare.
- **Schimbarea anuală.** Mersul 2026–2027 începe pe 13 decembrie 2026. Primul import real trebuie făcut pe fișierele 2026–2027, nu pe cele care expiră.
- **Mărime.** Fișierul CFR Călători are aproximativ 12 MB, deci trebuie citit în flux (`iterparse`), nu încărcat întreg în memorie.
- **Securitate.** Fișierele vin din exterior, așa că parserul folosește `defusedxml`, nu `xml.etree` direct.

## Recomandare

1. **Sursa:** XML-ul oficial de pe data.gov.ro, toți operatorii, anul de mers curent. Fără GTFS neoficial și fără site-uri sau aplicații comerciale de mers al trenurilor.
2. **Importul (#196):** comanda `montaro-pipelines transit import --file <xml>`, un fișier per rulare, cu înlocuirea atomică a datelor operatorului. Parserul citește în flux, cu `defusedxml`, și implementează regulile de la „Format” (tronsoane → opriri, ore peste miezul nopții, calendar cu mască de biți și excluderi).
3. **Stațiile:** potrivire cu POI-urile OSM `railway=station|halt`, după nume normalizat. Stațiile ambigue sau negăsite rămân fără coordonate și nu apar pe hartă.
4. **Atribuirea:** textul OGL de la „Licență” pe orice ecran cu trenuri, plus „CC BY 4.0” pentru Ferotrafic, lângă atribuirea OSM.
5. **Primul pas în #196:** descărcarea manuală a fișierului CFR Călători 2026–2027 și verificarea punctelor deschise de la „Riscuri” (`Zile`, `CalendarTren@Tip`). Dacă ceva diferă, se corectează întâi acest document și fixture-ul.
