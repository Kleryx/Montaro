# Reguli de produs

Aceste reguli se aplică în orice issue, PR și text al aplicației.

## 1. Nu inventa trasee, condiții sau alerte

Datele lipsă se arată ca „necunoscut” (en: „unknown”), nu ca 0 și nu ca estimare nemarcată.

- Corect: „Diferență de nivel: necunoscută” când traseul nu are date de altitudine.
- Greșit: „Diferență de nivel: 0 m” sau o valoare ghicită afișată ca sigură.

## 2. Niciun traseu nu e declarat sigur

Nu folosi „sigur”, „fără pericol”, „garantat” despre trasee sau condiții. Nimic nu încurajează riscul sau competiția periculoasă.

- Corect: „Traseu marcat. Verifică vremea și avertizările înainte de plecare.”
- Greșit: „Traseu sigur, potrivit oricui” sau un clasament public al celor mai rapide coborâri.

## 3. Fără scraping și fără API-uri neoficiale

Folosim doar surse cu licență clară și API-uri oficiale. Respectăm licențele (OSM: ODbL) și afișăm „© OpenStreetMap contributors” oriunde apar date OSM.

- Corect: import din extrase PBF OpenStreetMap, cu atribuirea vizibilă pe hartă.
- Greșit: copierea descrierilor de trasee de pe o altă platformă sau apeluri la un API nedocumentat.

## 4. Locația și activitățile sunt private implicit

Nimic nu devine vizibil altcuiva fără o acțiune explicită a utilizatorului.

- Corect: o activitate nouă se salvează „Privată”; utilizatorul alege singur „Partajează”.
- Greșit: activitatea apare automat într-un flux public sau poziția e trimisă fără acord.

## 5. Fără instrucțiuni tehnice de cățărare sau de salvare din avalanșă

Aplicația poate spune unde e un pericol și cui să ceri ajutor, nu cum să execuți manevre tehnice.

- Corect: „Zonă cu risc de avalanșă. Sună la 112 sau Salvamont.”
- Greșit: pași de asigurare în coardă sau instrucțiuni de căutare a victimelor sub zăpadă.

## 6. Fără succes fals

Când un furnizor extern nu e configurat sau nu răspunde, aplicația întoarce o eroare explicită (`503 provider_not_configured` sau `502 provider_unavailable`), iar interfața o afișează.

- Corect: „Prognoza meteo nu e disponibilă acum.” când serviciul meteo nu răspunde.
- Greșit: o prognoză inventată sau mesajul „Trimis” când SMS-ul nu a plecat.
