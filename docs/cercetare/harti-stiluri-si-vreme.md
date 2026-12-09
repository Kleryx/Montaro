# Stiluri de hartă: satelit, vreme pe hartă, hartă animată

Cercetare pentru #633, făcută pe 9 decembrie 2026, pornind de la o notă de testare (Paul, `feedback_notes`
b61d46bb). Nota cere mai multe tipuri de hartă cu un selector: hartă „reală” (satelit), 3D cum avem deja,
una mai animată și, poate, straturi de vreme (temperatură, umiditate, vânt).

**Pe scurt.**
- **Satelit:** facem stratul nostru din imaginile Copernicus Sentinel-2. Sunt gratuite, se pot folosi și
  comercial, iar atribuirea e simplă. Rezoluția e 10 m, deci arată bine până la zoom ~14. Fișierul îl
  servim din R2, prin Martin, ca pe celelalte straturi. Ortofoto ANCPI, Esri și MapTiler nu le folosim
  acum, din cauza licenței sau a costului.
- **Vreme pe hartă:** generăm tile-uri raster din prognoza deschisă ECMWF (CC BY 4.0, gratuită, cu
  atribuire), de câteva ori pe zi. RainViewer nu se poate folosi (doar uz personal și educațional), iar
  OpenWeatherMap cere cheie și are licența neclară.
- **Hartă „animată”:** primul pas e ieftin și folosește ce avem deja: umbrirea reliefului după ora
  zilei. Animația vremii în timp vine după stratul de vreme.

## Ce avem deja

- Selectorul de straturi și legenda (#129, `apps/web/src/features/map-layers/`).
- Temele de hartă luminoasă, întunecată și „Soare” (#103, `packages/map-style/src/themes/`).
- Relieful 3D, panta și curbele de nivel din Copernicus DEM (#128, #130, #618), servite de Martin din R2.
  Setup-ul e în [docs/operare/harti-si-tile-uri.md](../operare/harti-si-tile-uri.md).
- Vremea pe traseu (#89, #165), din Open-Meteo și MET Norway (`apps/api/montaro_api/modules/weather/`).
  API-ul are deja o adresă separată pentru abonamentul comercial Open-Meteo.

Ce lipsește pentru notă: un strat de satelit, straturi de vreme pe toată harta și orice fel de animație.

## 1. Satelit (hartă „reală”)

| Sursă | Rezoluție | Licență | Cost | Cum se servește | Recomandare |
| --- | --- | --- | --- | --- | --- |
| Copernicus Sentinel-2 L2A, mozaic făcut de noi | 10 m | deschisă, inclusiv uz comercial, cu atribuire | gratuit (doar procesare; descărcarea din unele bucket-uri AWS e „requester pays”) | pipeline → PMTiles → R2 → Martin | **Da** |
| EOX Sentinel-2 cloudless 2016 | 10 m | CC BY 4.0 | gratuit | descărcare unică → PMTiles → R2 | **Da, ca soluție rapidă** până e gata mozaicul nostru |
| EOX Sentinel-2 cloudless 2018–2024 | 10 m | CC BY-NC-SA 4.0 (necomercial) sau licență comercială EOX | plătit pentru uz comercial | serviciul EOX | **Nu** |
| ANCPI ortofotoplan (WMS) | 0,2–0,5 m | neclară; metadatele spun că se folosește doar pentru lucrarea pentru care a fost cerut | necunoscut | WMS ANCPI | **Nu acum**: întâi se cere acordul ANCPI |
| Esri World Imagery | sub 1 m | termenii Esri; folosirea în afara ArcGIS cere cont pe ArcGIS Location Platform | plătit, pe sesiuni | serviciul Esri | **Nu** |
| MapTiler Satellite | sub 1 m (plătit) | planul gratuit e doar necomercial; satelit de rezoluție mare doar plătit | plătit | serviciul MapTiler | **Nu acum** |

**De ce Sentinel-2 făcut de noi.**
- E singura sursă găsită care e și gratuită, și liberă pentru uz comercial, și o putem servi din R2 ca pe
  celelalte straturi. Nu depindem de un serviciu extern la fiecare tile.
- Atribuirea e: „Contains modified Copernicus Sentinel data [an]”. Se adaugă în atribuirea hărții.
- Limita e rezoluția: 10 m. La zoom 15–16 imaginea devine neclară. Stratul se oprește la zoom 14
  (sau se arată estompat peste), iar harta vectorială rămâne deasupra.
- Ce trebuie construit: alegerea scenelor de vară fără nori pentru România, mozaicul, culorile (RGB
  natural) și tăierea în PMTiles. Pentru toată țara la zoom 14, fișierul are ordinul a zeci de GB, deci
  trebuie verificat spațiul din R2.

**Soluția rapidă (EOX 2016).** Imaginea e din 2016, deci veche, dar licența CC BY 4.0 permite uz
comercial. Atribuirea cerută: „Sentinel-2 cloudless - https://s2maps.eu by EOX IT Services GmbH (Contains
modified Copernicus Sentinel data 2016 & 2017)”. Înainte de folosire, cine o integrează confirmă
licența pe pagina EOX.

**ANCPI.** Ortofotoplanul are rezoluția cea mai bună pentru munții României, dar n-am găsit o licență
care să permită afișarea lui într-o aplicație publică. Pentru modelul de teren, ANCPI are o licență
deschisă cu atribuirea „Date realizate de ANCPI”. Un om din echipă poate întreba ANCPI dacă se aplică
și la ortofoto. Până atunci nu-l folosim.

## 2. Straturi de vreme pe hartă

| Sursă | Ce dă | Licență | Cost | Recomandare |
| --- | --- | --- | --- | --- |
| ECMWF open data (IFS, AIFS) | prognoză pe grilă, GRIB2: temperatură, vânt, precipitații, nori, umiditate | CC BY 4.0 + termenii ECMWF | gratuit (fără cost pentru informație) | **Da** |
| Open-Meteo | aceleași mărimi, prin API, pe puncte | datele CC BY 4.0; API-ul gratuit e doar necomercial | abonament pentru uz comercial | **Da pentru puncte** (ce facem deja), **nu pentru hărți întregi** |
| OpenWeatherMap Weather maps 1.0 | tile-uri gata făcute: temperatură, vânt, nori, presiune, precipitații, la 3 ore | „Open License” sau ODbL, neclar | gratuit cu cheie | **Nu acum**: licența și cheia trebuie verificate de un om |
| RainViewer | radar de precipitații, ultimele 2 ore | doar uz personal și educațional | gratuit | **Nu** |

**De ce ECMWF.** Licența e clară și permite uz comercial, cu atribuire (de exemplu „Adapted from ECMWF
IFS forecast data, licensed under CC BY 4.0”). Datele sunt pe grilă, așa că le putem transforma noi în
tile-uri raster, cu aceeași paletă de culori ca restul hărții. Fișierele se pot descărca pe bucăți (HTTP
range), deci luăm doar mărimile și zona României.

Ce trebuie construit:
- un job în pipeline, rulat la fiecare prognoză nouă (de 2–4 ori pe zi), care descarcă temperatura,
  vântul, precipitațiile și norii pentru România, pentru următoarele 24–48 de ore;
- tile-uri raster colorate (de exemplu câte un PMTiles pe oră de prognoză), urcate în R2;
- în API, la `GET /api/v1/map/config`, lista orelor disponibile;
- pe web, straturile noi în selectorul de straturi, cu ora prognozei afișată clar și o legendă cu scara
  de culori.

Rezoluția ECMWF e de ordinul a 9–25 km. Pe munte, prognoza la nivelul unei creste poate diferi mult de
realitate. Stratul trebuie prezentat ca prognoză generală, nu ca valoare exactă pe un traseu, iar pagina
traseului rămâne locul pentru vremea pe puncte (#165).

## 3. Hartă „animată”

| Variantă | Ce înseamnă | Cum se face | Efort | Recomandare |
| --- | --- | --- | --- | --- |
| Lumina după ora zilei | umbrirea reliefului se mută după poziția soarelui, cu un control de oră | `hillshade-illumination-direction` în MapLibre, pe DEM-ul pe care îl avem | mic | **Da, acum** |
| Vremea în timp | animarea prognozei oră cu oră (nori, precipitații, vânt), cu play/pauză | cadre raster schimbate pe rând, ca în exemplul MapLibre „Animate a series of images”, sau pluginul `maplibre-gl-temporal-control` | mediu | **Da, după stratul de vreme** |
| Particule de vânt | linii care curg în direcția vântului | MapLibre nu are stratul `raster-array` din Mapbox; trebuie un strat WebGL scris de noi | mare | **Mai târziu** |
| Iconițe și trasee animate | mici animații la hover și la selecție | issue separat, #637 | – | (în #637) |

Orice animație respectă `prefers-reduced-motion`: fără animație automată, doar un control manual.

## Issues propuse

Le creează un om sau un agent după ce owner-ul alege. Toate au textele în română și engleză și
atribuirea surselor în harta web.

1. **Harta: strat de satelit din Sentinel-2 (EOX 2016, soluția rapidă).** Descărcare unică pentru
   România, PMTiles în R2, strat nou în selector, atribuire. Depinde de: nimic.
2. **Pipeline: mozaic Sentinel-2 propriu pentru România.** Alegerea scenelor fără nori, mozaic, PMTiles
   până la zoom 14, înlocuiește stratul din issue-ul 1. Depinde de: 1.
3. **Human-todo: întreabă ANCPI dacă ortofotoplanul se poate afișa într-o aplicație publică.** Depinde
   de: nimic.
4. **Pipeline: straturi de vreme din ECMWF open data.** Job programat, tile-uri raster pe ore pentru
   temperatură, vânt, precipitații și nori, urcate în R2, plus lista orelor în `map/config`. Depinde de:
   nimic.
5. **Harta: straturile de vreme în selector, cu ora prognozei și legenda de culori.** Depinde de: 4.
6. **Harta: animația prognozei în timp, cu play/pauză și cursor de oră.** Depinde de: 5.
7. **Harta: umbrirea reliefului după ora zilei.** Control de oră care mută lumina pe relief. Depinde de:
   nimic.

## Riscuri și ce trebuie verificat

- Licențele de mai sus vin din paginile publice ale furnizorilor, citite pe 9 decembrie 2026. Cine
  implementează un strat confirmă licența și textul de atribuire pe pagina sursei, în ziua respectivă.
- Spațiul din R2 pentru satelit (zeci de GB) și pentru vreme (fișiere noi de câteva ori pe zi, cele vechi
  se șterg) trebuie verificat față de planul contului.
- Datele de vreme pe grilă nu spun nimic sigur despre condițiile de pe un traseu anume. Textul din
  interfață spune clar că e o prognoză generală.

## Surse

- [EOX: Sentinel-2 cloudless 2022 (licențele pe ani)](https://eox.at/2023/10/sentinel-2-cloudless-2022/)
- [EOX: Sentinel-2 cloudless 2024 (textele de atribuire)](https://eox.at/2025/03/sentinel-2-cloudless-2024/)
- [AWS Registry of Open Data: Sentinel-2 Cloud-Optimized GeoTIFFs](https://registry.opendata.aws/sentinel-2-l2a-cogs/)
- [Sentinel Hub: Sentinel-2 L2A (licență și atribuire)](https://docs.sentinel-hub.com/api/latest/data/sentinel-2-l2a/)
- [INSPIRE Geoportal: metadatele ortofotoplanului ANCPI](https://inspire-geoportal.ec.europa.eu/srv/api/records/1623228948931r5372581473647313)
- [Esri: ArcGIS Location Platform, FAQ](https://location.arcgis.com/faq/)
- [MapTiler: prețuri Cloud](https://www.maptiler.com/cloud/pricing/)
- [ECMWF: open data](https://ecmwf.int/en/forecasts/datasets/open-data)
- [Open-Meteo: termeni](https://open-meteo.com/en/terms)
- [OpenWeatherMap: Weather maps 1.0](https://openweathermap.org/api/weathermaps)
- [RainViewer: API](https://rainviewer.com/api.html)
- [MapLibre: Animate a series of images](https://maplibre.org/maplibre-gl-js/docs/examples/animate-a-series-of-images/)
