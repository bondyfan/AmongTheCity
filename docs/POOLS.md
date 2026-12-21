# Bazény v Česku

Hra čte obrysy z `public/data/regions/cz/pools.json`. Každá položka patří
jedné dlaždici českého regionu. Souřadnice se rozbalují až při jejím
načtení. Vstupní mapové dlaždice a pořadí ID původních objektů zůstávají
stejné. Letecké snímky nejsou součástí této vrstvy a hráč si nemusí zapínat
fotografický podklad.

## Stav k 21. 12. 2026

Mapa obsahuje 13 479 bazénů v 1 703 českých dlaždicích. Z toho je 12 422
z OpenStreetMap, 983 ze ZABAGED® a 74 z místního průzkumu. Celkem
8 024 záznamů nese výslovné označení soukromého přístupu.

Ve 3D je 13 255 venkovních bazénů u země a 7 na střechách. U pozemních
bazénů může hráč vstoupit do vody a vylézt na přístupném břehu.
Výška terénu pochází z mřížky s krokem 20 m, takže na svahu může být
spodní stěna vyšší než ve skutečnosti. Na podrobné mapě zůstává i 216
bazénů označených jako vnitřní nebo ležících v budovách a jeden střešní
bez odpovídající střechy. Těchto 217 záznamů nemá 3D model.

U 200 malých soukromých bazénů s údajem `location=roof` v místech
bez budovy předpokládáme posuvné zastřešení zahradního bazénu.
Zobrazuje se jako otevřený zapuštěný bazén. Jde o odhad podle polohy
a kontroly vzorku, nikoli o ověření všech jednotlivých zahrad.

## Původ dat

- © [přispěvatelé OpenStreetMap](https://www.openstreetmap.org/copyright),
  [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/).
  [Výřez Geofabrik](https://download.geofabrik.de/europe/czech-republic.html)
  ze dne 20. 12. 2026. Značky `leisure=swimming_pool`,
  `water=swimming_pool` a `amenity=swimming_pool`. Samotný areál
  koupaliště nebo sportoviště neurčuje polohu vodní hladiny.
- © ČÚZK, 2026, [ZABAGED®](https://ags.cuzk.gov.cz/arcgis/rest/services/ZABAGED_POLOHOPIS/MapServer/107)
  s podtypem `BA` a [Ortofoto ČR](https://ags.cuzk.gov.cz/arcgis1/rest/services/ORTOFOTO/MapServer).
  [Podmínky ČÚZK](https://cuzk.gov.cz/Predpisy/Podminky-poskytovani-prostor-dat-a-sitovych-sluzeb/Podminky-poskytovani-prostorovych-dat-CUZK.aspx),
  [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Stav služeb
  k 21. 12. 2026. Datum přístupu neudává datum pořízení jednotlivých snímků.
  Úpravy zahrnují výběr, převod do souřadnic hry, obkreslení, zjednodušení
  a sloučení překryvů. Výsledná databáze je dostupná pod ODbL 1.0.

## Jak číst mapu

První znak zdroje označuje relaci (`r`), cestu (`w`) nebo bod (`n`) OSM,
objekt ZABAGED® (`z`) nebo ručně zkontrolovaný odhad z ortofota (`a`).
Po něm následuje ID, případně pořadí v souboru `scripts/pools/brozany.json`
od nuly. Každý řádek dále obsahuje typ, příznak explicitního soukromého
přístupu, obvod, volitelně ostrovy a podklad střechy. U každého prstence
je první dvojice absolutní, další jsou přírůstky v decimetrech.

Přednost mají detailní geometrie OSM včetně ostrovů. Výrazný překryv
s menší plochou obvykle znamená, že druhý zdroj popisuje stejný bazén.
U tří posunutých obrysů má po kontrole snímků přednost ZABAGED®.
Osamoceným bodům dáváme orientační půdorys podle rozměrů z mapy, jinak
kruh o průměru 4 m. Malé kruhové bazény bez údaje o konstrukci dostávají
nadzemní model. Záznam bez soukromého označení nedokládá veřejný přístup.

## Průzkum u Pardubic

Brozany a části okolních obcí včetně Rábů a Starého Hradiště pokrývá
obdélník 3 × 2 km, ve hře x od 1 250 do 4 250 m a z od −5 050 do −3 050 m.
24 výřezů WMS má krok 15 cm a okraj 8 m na každé straně. Na snímcích
se hledají modré plochy, světlé obruby, hrany, kruhy, ovály a obdélníky.
Detektor vyřazuje místa u silnic, budov a dalších překážek. Z 2 708 návrhů
prošlo 552 do obrazové kontroly, 101 do užšího výběru a 74 do seznamu
upravených obrysů. Tento odhad nemá ověření v terénu. Zastřešení, stín,
sezónní bazény, plachty i změny po snímkování jsou zdrojem nejistoty.

## Obnova dat

Příkazy spouštěj z kořene projektu. Python vyžaduje osmium a Shapely 2,
pro průzkum také NumPy a opencv-python-headless. Použij prázdnou pracovní
složku mimo repozitář. Při dalším spuštění se využije místní kopie dotazu
ZABAGED® a snímků WMS.

```sh
work=$(mktemp -d)
node --max-old-space-size=2048 scripts/pools/site.mjs "$work"
python3 scripts/pools/aerial.py "$work"
```

Soubor `review.json` slouží pouze ke kontrole. Pole `tile` označuje snímek,
`u,v` střed v pixelech a `o` navržený obrys v metrech. Před aktualizací
`brozany.json` ručně porovnej kandidáty se snímky a oprav tvary. Pro obnovu
se stávajícím výběrem stačí samotná celostátní část.

```sh
python3 scripts/pools/survey.py "$work" /cesta/czech-republic-261220.osm.pbf
node --max-old-space-size=2048 scripts/pools/catalog.mjs "$work"
node --max-old-space-size=3000 --test tests/pools.test.mjs
```
