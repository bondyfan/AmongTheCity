# Hřiště v mapových balících

Původní vrstva `green` pod typem `pitch` slučuje sportoviště, dětská hřiště i obvody stadionů. V českých dlaždicích má `sp=soccer` mimo jiné 55 obvodů stadionů. Samotné `sp` proto nestačí k umístění branek. Importér uchovává nově i druh plochy `game` a podrobnější povrch `finish` u cest i relací.

## Doplnění existujících map

Každý region má vedle manifestu nepovinný soubor `sports.json`. Skript znovu promítne a zjednoduší geometrii OSM stejným postupem jako původní import, porovná celý vnější obrys i vnitřní otvory a zapíše dva znaky na plochu. Nejednoznačnou shodu nechá bez určení. Při načtení se ověřuje počet a kontrolní součet souřadnic v pořadí dlaždice. Při změně geometrie se doplněk pro tuto dlaždici vynechá. Značky přímo v mapě mají přednost.

Bod `leisure=playground` mimo okolí evidovaných ploch může přidat jedno malé pružinové houpadlo bez změny povrchu. Pro odstranění možných duplicit se používá síť čtverců po 10 m. Tyto body dostávají ID až za stávajícími objekty.

V kořenu projektu lze pro jeden region zopakovat průzkum. Zapíše se jen příslušný doplněk, původní dlaždice zůstanou beze změny.

```sh
ATC_REGION=cz node --max-old-space-size=4096 scripts/survey-sports.mjs cesta/k/datům.osm.pbf
node --test tests/sports.test.mjs tests/sports-mahe.test.mjs
```

Podklady © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), licence [ODbL 1.0](https://opendatacommons.org/licenses/odbl/1-0/). Pro českou, belgickou a seychelskou mapu byly použity výřezy [Geofabrik](https://download.geofabrik.de/) z 16., 17. a 18. prosince 2026. Pro okolí Cape Canaveral se použil výstup [Overpass API](https://overpass-api.de/api/interpreter) z 19. prosince 2026. Skript přijímá i odpověď v JSON s geometrií.

```overpass
[out:json][timeout:35];
nwr[leisure~"^(stadium|pitch|playground)$"](28.45,-80.78,28.75,-80.45);
out geom;
```

## Rozsah kontroly z 19. prosince 2026

| Region | Shodné obrysy / všechny | Fotbal | Dětské plochy | Další dětské body |
| --- | ---: | ---: | ---: | ---: |
| Česko | 43 505 / 43 514 | 7 084 | 11 087 | 3 782 |
| Liège | 670 / 670 | 153 | 76 | 44 |
| Mahé | 36 / 37 | 10 | 1 | 5 |
| Cape Canaveral | 13 / 13 | 0 | 3 | 0 |

Jde o mapové záznamy. V Česku prošlo samostatnou geometrickou kontrolou v jednotlivých dlaždicích 6 166 fotbalových ploch, 10 996 dětských ploch a 3 521 bodů. Při hraní ještě záleží na překážkách ze sousedních dlaždic a u herních prvků také na sklonu. Hra přiřadí vybavení podle typu místa a volného prostoru. Přesná sestava konkrétního hřiště ani materiál bez mapové značky nejsou ověřené.

## Vykreslení a průchodnost

- `js/sports/plan.js` odvodí osy z obrysu, zohlední cesty, koleje, zdi, budovy, vodu, mobiliář a volné místo mezi prvky. Nepravidelné nebo příliš malé kurty mohou zůstat bez čar a vybavení.
- Plochy stadionů a kryté objekty nedostanou vybavení. U neurčených a víceúčelových ploch se nedoplňuje konkrétní sport. Zaznamenaný povrch má přednost před typickou barevností daného sportu.
- `js/sports/render.js` používá stávající geometrii povrchu a společnou dávku uličních objektů. Síť, sloupky a čáry se objeví při načtení detailní části mapy i na nízkou kvalitu. Vzdálené obrysy budov neobsahují sportovní vybavení.
- Pevné části používají místní kolize po dobu existence geometrie. Brankou i sítí lze projít. Vybavení je statické, bez simulace zápasu. Oba klienti odvodí polohu ze stejných dat, bez nových síťových událostí.
- Test na Mahé kontroluje 193 bodů na pomezní čáře u konce vyvýšené pěšiny. Paprsek shora musí v každém bodě narazit na značení dříve než na podklad.
