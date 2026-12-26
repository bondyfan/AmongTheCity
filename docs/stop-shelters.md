# Přístřešky MHD v české mapě

Ověřeno 26. 12. 2026. U Paláce Pardubice jde o **Masarykovo náměstí**. V kampusu jsou dvě různé zastávky. **Univerzita** leží na Studentské, **Terminál Univerzita** na Hradecké. Přednádražní prostor na náměstí Jana Pernera dál obsluhuje jeho vlastní model.

## Stanoviště a směry

Souřadnice WGS84 udávají původní bod zastávky. Model může posunout sloupek kolmo k obrubníku. Bod, kterým trasa vyhledává zastávku, zůstává na mapových souřadnicích.

| Zastávka | Stanoviště a směr | Šířka, délka | OSM | Krytí |
|---|---|---|---|---|
| Masarykovo náměstí | 1, Zimní stadion | 50.0374453, 15.7696888 | [bod](https://www.openstreetmap.org/node/2929789814) | [střecha](https://www.openstreetmap.org/way/1390726210) |
| Masarykovo náměstí | 2, u Paláce, např. 17. listopadu a Palackého | 50.0372712, 15.7695063 | [bod](https://www.openstreetmap.org/node/308353081) | [střecha](https://www.openstreetmap.org/way/1390726211) |
| Masarykovo náměstí | 3, Náměstí Republiky | 50.0378767, 15.7695407 | [bod](https://www.openstreetmap.org/node/418873437) | [střecha](https://www.openstreetmap.org/way/1390726209) |
| Palackého | u druhé strany Paláce | 50.0360982, 15.7679101 | [bod](https://www.openstreetmap.org/node/418873452) | bez přístřešku |
| Univerzita | ke Stavařovu | 50.0486587, 15.7704408 | [bod](https://www.openstreetmap.org/node/429938387) | [přístřešek](https://www.openstreetmap.org/node/10674500077) |
| Univerzita | Cihelna, točna | 50.0485445, 15.7708444 | [bod](https://www.openstreetmap.org/node/429938390) | bez přístřešku |
| Terminál Univerzita | 1, MHD k Poděbradské | 50.0497113, 15.7657649 | [bod](https://www.openstreetmap.org/node/429938391) | [východ](https://www.openstreetmap.org/way/1156164995) |
| Terminál Univerzita | 2, MHD ke Stavařovu | 50.0492866, 15.7655381 | [bod](https://www.openstreetmap.org/node/429938392) | [západ](https://www.openstreetmap.org/way/1156164994) |
| Terminál Univerzita | 3, linková doprava na Hradec Králové | 50.0495428, 15.7657920 | [bod](https://www.openstreetmap.org/node/10965664390) | společná s 1 |
| Terminál Univerzita | 4, linková doprava na Chrudim | 50.0494773, 15.7654930 | [bod](https://www.openstreetmap.org/node/10965664389) | společná s 2 |
| Polabiny, hotel | kontrolní stanoviště na obou stranách | 50.0477153, 15.7630593 a 50.0479393, 15.7637200 | [bod](https://www.openstreetmap.org/node/429938397), [protější bod](https://www.openstreetmap.org/node/429938396) | dva přístřešky |

Pro typ a proporce sloužily [fotografie terminálu města Pardubice](https://pardubice.eu/terminal-univerzita) a [fotoreportáž projektu Zastávka z června 2024](https://zastavka.net/fd-cr/pardubice24.phtml), zvlášť snímky 11, 12 a 39. Geometrie vznikla přímo v kódu. Snímky nejsou součástí herních dat. Vzhled je aproximace, zejména na Studentské, kde je v mapě jen bod.

Rozdělení stanovišť uvádí [DPMP](https://www.dpmp.cz/terminaly-hd/mhd-a-mezimestska-autobusova-doprava.html). Tabulky linek vycházejí z [jízdních řádů DPMP](https://www.dpmp.cz/cestovani-mhd/jizdni-rady.html) platných od 13. 12. 2026. Viz [7](https://www.dpmp.cz/cestovani-mhd/jizdni-rady/7-25.html), [16](https://www.dpmp.cz/cestovani-mhd/jizdni-rady/16-35.html) a [30](https://www.dpmp.cz/cestovani-mhd/jizdni-rady/30-42.html). Papírové řády jsou grafika z atlasu. Čísla na označníku neznamenají, že jsou ve hře simulovány všechny reálné spoje. Při změnách linek ověřit tabulku v `js/stop-shelters/platforms.js` a výjimku pro starý záznam linky 16 v `calls.js`. Ostatní zastávky čtou dostupné linky ze sítě ve hře.

## Přiřazení a údržba

- Nový import v `scripts/lib/osm-features.mjs` zachová na budově `shelter_type=public_transport` jako `busShelter`, na označníku `shelter=no` a `local_ref`. Kvůli existujícím dlaždicím není nutné převádět mapu znovu.
- Pro původní české ATC1 obsahuje `survey.js` místní souřadnice shodných půdorysů. Zdroj tvoří © [přispěvatelé OpenStreetMap](https://www.openstreetmap.org/copyright), [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/), výřez Overpass z 26. 12. 2026. Načítá se jako statický modul bez požadavků na vnější službu.
- Pro opakování kontroly vybrat v českém výřezu uzavřené cesty s `building` a `shelter_type=public_transport` včetně geometrie. Převést lomové body pomocí `xOf` a `zOf` ze `scripts/lib/world-area.mjs`, zaokrouhlit na decimetry a odebrat opakovaný poslední bod. Porovnat celý sled s `b.o` z příslušné dlaždice v `public/data/regions/cz/tiles`. Ověřit bod `bus_stop` do 24 m od průměru vrcholů. Kontrola našla 2 491 shod. Po výběru typů a vyloučení nejednoznačných objektů zůstalo v tabulce 2 463 klíčů. Každý obsahuje první a prostřední vrchol v decimetrech vůči počátku dlaždice. Při změně geometrie je potřeba shodu přepočítat.
- `map.js` ještě kontroluje rozměry, nejbližší zastávku, výšku, otvory, využití a ručně modelované lokality. Samotná velikost budovy či vzdálenost od silnice nestačí. Terminál má v OSM jen dvě střechy ve vrstvě 1, obě identifikuje zvlášť. Na Studentské vloží půdorys jen při přítomnosti skutečného bodu přístřešku. Stávající vykreslování vybavení uvnitř individuálního modelu vynechá druhou čekárnu.
- `model.js` používá pro plný model a kolize stejný rozvrh. Dálková verze ponechá střechu a podpěry. Prosklení, plakáty a papírové řády sdílejí atlas ulice. `surface-plan.js` předává obrys dlažby vegetaci. Ve směru k vozovce zůstává volný nástupní prostor.
- `streets.js` a `meshes.js` sdílejí výpočet strany zálivu. Na Hradecké je pro každou dvojici stanovišť jeden průběžný záliv. Vůz načtený během stání používá stejnou boční vzdálenost jako při příjezdu. V `realines.js` se vzdálenosti zastavení počítají od vstupu do simulovaného úseku, posun na první hraně se započítá jen jednou.

## Kontrola

Po kontrole kapacity přes `"$HOME/.local/bin/atc-heavy" --status` použít pro každý běh samostatný chráněný příkaz. Prohlížeč vyžaduje místní Playwright Core (případně cestu v `PLAYWRIGHT_MODULE`) a Chrome s aktivním WebGPU. Volitelný druhý argument je soubor `webgpu.json` z původního běhu. Přepínač `TRIAL_BUS=1` po běžných záběrech přidá místní časově posunutý spoj 3.

```sh
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=4096 --test --test-concurrency=1 tests/stop-shelters.test.mjs tests/bus-bay.test.mjs tests/pardubice-forecourt.test.mjs tests/realtransit.test.mjs
```

```sh
"$HOME/.local/bin/atc-heavy" --status
TRIAL_BUS=1 "$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=4096 tests/stop-shelters-browser.mjs "$OUT" "$BASELINE"
```
