# Národní mapy ATC1

## Česká mapa

Hra čte `public/data/regions/cz/manifest.json`. Souřadnice zůstávají v metrech
od pardubického nádraží. Původních 351 pozic v seznamu dlaždic je zachováno.
Při obnově OSM se mohou měnit pořadí a počty objektů uvnitř dlaždice.
Pro trvalé úpravy budov proto používej stabilní prostorový klíč.

- Jediný celostátní výřez OSM se rozděluje podle prvního vrcholu. Obálka vody
  v manifestu zajistí načtení vzdáleného vlastníka dlouhé řeky. Vyhledání
  dlaždic a linek používá místní index. Výškové mapy mimo okolí hráče se uvolňují.
- `tiles/*.atc`, `routes/*.atc`, `overview.atc`, `places.atc` a `lights.atc` mají
  vlastní gzip obal. Server je má poskytovat jako binární soubory bez dodatečného
  označení samotného obsahu pomocí Content-Encoding. Hlavičku ATC1 následuje počátek
  dlaždice v decimetrech a vrstvy objektů. Cesty se ukládají jako celočíselné
  rozdíly, opakované texty a schémata jako místní číselné odkazy. Hodnoty mimo
  mřížku ukládá kodek beze ztráty přesnosti. Převod ověřuje každou vrstvu
  opětovným přečtením a porovnáním s původní hodnotou.
- `terrain/*.atg` uchovává 241 × 241 výšek v decimetrech na 20m mřížce.
  Po rozdílové předpovědi se ukládají zvlášť nižší a vyšší bajty a gzip.
  DMR 5G má přednost. Chybějící body na okraji doplňuje bilineární vzorek
  z Mapzen Terrarium na úrovni 11. Tento zdroj má hrubší rozlišení.
- `canopy/*.atg` obsahuje gzipovanou mřížku 481 × 481 po 10 m. Rozdíl DMP
  a terénu je po 25 cm. Hodnota 255 značí chybějící měření. Stromy, interiéry,
  vybavení a obyvatelé vznikají až v okolí hráče. `ground` je doplňková
  klasifikace povrchů pouze na osmi původních místech.
- `js/building-changes.js` ukládá při existujícím bodu automatického uložení
  v sólo hře pouze změněné dveře, světla a výtahy paneláků. Klíčem je region,
  střed domu a počet podlaží. Platí limit 20 000 změněných součástí na uloženou
  hru. Změny celé destrukční fyziky ani multiplayer se do této vrstvy nezapisují.
- Souborová data české mapy zahrnují ATC1 a sdílené dlaždice `data/ground/`.
  Starší `public/data/tiles`, `routes`, `terrain`, `canopy` a tři kořenové JSON
  soubory zůstávají v pracovním adresáři pro regresní testy. Vite je vynechá
  při kopírování do distribuce. Mahé a nouzový `pardubice.json` zůstávají dostupné.

## Detail mapy, hledání a navigace

Rozhoduje delší strana viditelného výřezu mapy M. Při záběru do 20 km
se ulice, domy, zeleň a voda načítají podle výřezu. Mapa použije dostupné
místní objekty a pro vzdálená místa přečte samostatné 2D cesty ze stejných
dlaždic. Posun mapy neaktivuje fyziku ani 3D scénu v cíli. Zavření mapy
uvolní vzdálený detail. Při záběru nad 20 km až do 80 km doplňuje český
přehled o vedlejší silnice ze 77 balíčků v `map-roads/`. Při větším oddálení
zůstává celostátní přehled.

Pole pro hledání (Ctrl+F nebo Cmd+F) přijímá i části názvů bez diakritiky.
Výběr výsledku nastaví cíl. Index ulic `map-streets.bin` se načte při prvním
dotazu. Český balík má 89 741 bodů, každý na skutečném úseku pojmenované
ulice nebo cesty. Ulice bez přiřazené obce lze najít jen podle názvu.
Čísla domů index neobsahuje.

Tlačítko **Celá trasa** přizpůsobí výřez zbývající cestě včetně oklik.
Navigace s dálkovou trasou z přehledové mapy načítá až 192 souborů podél
cesty. Na začátku a u cíle zahrne také obslužné komunikace. Pro plánování
bez známé dálkové trasy zůstává limit 40 souborů.

Po změně silnic zkontroluj `map-roads/` a při změně dat přidej `--write`.
Průzkum ulic rovnou přepíše indexy všech čtyř regionů a potřebuje stejných
sedm stránek RÚIAN Obec jako průzkum míst níže.

```sh
"$HOME/.local/bin/atc-heavy" --status
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=3072 scripts/survey-map-roads.mjs
"$HOME/.local/bin/atc-heavy" --status
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=3072 scripts/survey-map-streets.mjs cesta/obce*
```

## Místa na velké mapě a na minimapě

Obě mapy i vyhledávání používají regionální soubor `map-places.json`.
Obsahuje jen polohy a popisky. Na velké mapě se tak zobrazí i cíle
v oblasti, kde ještě hráč nebyl. Česká verze z 31. 12. 2026 obsahuje
18 903 míst včetně 797 vchodů do [řeznictví](BUTCHERS.md), 6 129 ploch
hřbitovů a 3 143 čerpacích stanic. U hřbitovů leží bod uvnitř plochy
mimo vyříznuté otvory. Sousední části stejného typu se při oddálení
zobrazují společně. Veřejné služby zahrnují nádraží, nemocnice,
policii a hasiče. [Pouliční dealeři](PRISM.md) mají samostatné trasy.

Po změně dlaždic, poloh provozoven nebo hřbitovů lze seznam zkontrolovat
ze stejných sedmi stránek RÚIAN Obec jako v průzkumu tras. Volba `--write`
obnoví jen soubory `map-places.json`. Před každou kontrolou ověř volný slot.

```sh
"$HOME/.local/bin/atc-heavy" --status
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=3072 scripts/survey-map-places.mjs cesta/obce*
"$HOME/.local/bin/atc-heavy" --status
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=2048 --test --test-concurrency=1 tests/map-places.test.mjs
```

Podklady © [přispěvatelé OpenStreetMap](https://www.openstreetmap.org/copyright),
ODbL 1.0, a ČÚZK, RÚIAN Obec ze dne 20. 12. 2026.

## Obnova a další země

`scripts/fetch-world.mjs` je český postup. Ukládá nové soubory nejprve do
pracovního adresáře a při výměně ponechá předchozí data v `data/regions/cz`.
Každý vstupní adresář OSM smí obsahovat jen výřezy daného balíku.
Pro opakované použití v dalších zemích jsou jednotlivé kroky samostatné.

1. Přidej balík do `js/country-packs.js` včetně počátku, obálky, volitelných
   řádků `rows[tz] = [[west,east], ...]` s uzavřenými intervaly dlaždic,
   lokálního výchozího bodu, nemocnic, směru provozu a času. Velké státy lze
   dělit do více místních soustav. Při výběru počátku a posunu zkontroluj
   rozsah uložených souřadnic a kolize s ručně zadanými českými objekty.
2. Nastav `ATC_REGION` na klíč balíku, `OSM_DIR`, `RAW_DIR`, `GRID_DIR`,
   `FILL_DIR` na jeho samostatné pracovní složky. Proveď rozdělení pomocí
   `scripts/split-extracts.mjs` a načti názvy pomocí `scripts/fetch-places.mjs`
   s `OUT_DIR` pro seznam míst. Rozdělení smaže dosavadní JSON v `RAW_DIR`.
3. Doplň národní výšky do `GRID_DIR` nebo použij `scripts/fetch-edge-heights.mjs`
   pro pokrytí všech chybějících bodů. Ověř místní licence, zdroje, rozsah
   a návaznost výšek. Bez modelu korun se pro porost použijí objekty OSM.
4. Do nového `OUT_DIR` ulož rastry pomocí `scripts/pack-heights.mjs` a mapové
   vrstvy pomocí `scripts/import-country.mjs` s `PLACES_FILE` z kroku 2.
   Pro aktualizaci předej `BASE_MANIFEST` ze stejné soustavy. Po kontrole
   vlož složku do `public/data/regions/<id>/`. Parametr `?region=<id>` vybírá
   balík. Přechod mezi regiony dnes probíhá načtením dalšího světa. Plynulé
   přejetí hranice autem a celoevropské trasování zatím implementované nejsou.

## Kontrola

```sh
node --max-old-space-size=4096 --test --test-concurrency=1 tests/country-map.test.mjs tests/czechia.test.mjs
```

Test projde vazby manifestu, dosah dat na krajích země a všechna startovní místa
přes skutečné načítání mapy. Při kontrole FPS zachovej stejnou kameru, počasí,
čas, rozlišení a nastavení ortofota. Uveď zvlášť srovnání stejného výřezu a
celých balíků. Přenos při jízdě je jen výsek datové sady.
