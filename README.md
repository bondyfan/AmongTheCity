# Among The City | Česko

Hra ve three.js. Český svět tvoří 3 704 dlaždic o straně 4,8 km. Ve hře
jsou půdorysy budov, silnice, železnice, vodní plochy, vegetace a názvy
míst z OpenStreetMap. Terén používá výšky ČÚZK a na okraji datového
pokrytí také Mapzen. Podrobnost budov závisí na podkladech. Chybějící
údaje, interiéry a vybavení doplňuje hra procedurálně.

## Spuštění

```sh
npm install
npm run dev
```

Na http://localhost:5180/ zvol **Kampaň** pro příběh nebo **Volná hra**
pro hraní bez povinných misí. Po kliknutí na Volnou hru vyber v okně
Pardubice, Prahu, Brno nebo Zlín. Ve výchozím nastavení je volná hra
bez policie a plateb, zaparkovaná auta jsou odemčená. Zaškrtni
**Realistická pravidla** pro běžné hlídky, zámky a ceny. Volba platí
pro celé hraní včetně letů mezi regiony. V obou případech na tebe při
startu a po oživení u nemocnice čeká odemčený modrý Volkswagen Golf IV.

Kampaň a multiplayer používají původní uloženou hru. Volná hra ukládá
postup samostatně, například při potvrzení změny oblečení. Mapu otevře klávesa M.

V multiplayeru se při vydání nové verze objeví upozornění **Nová verze hry**.
Jakmile se ti to hodí, klikni na **Obnovit stránku** a znovu se připoj.
Pokud myší ovládáš kameru, uvolni kurzor klávesou **Esc**. Hra stránku
sama neobnovuje.

## Na Dubinu!

Z hlavní nabídky nebo přes `#dubina` otevři časovku z pardubického nádraží
na parkoviště u Lidlu. Po odpočtu se rozjedeš v modré Octavii. Navigace
ukazuje doporučenou cestu, trasu si vybíráš sám. Klávesou **E** otevřeš
restart a návrat do menu. Čas při otevřené nabídce běží dál.

Provoz má běžnou hustotu. Každý pokus začíná za jasného letního poledne.
Čas aut, MHD a semaforů běží až od povelu **JEĎ!**. Auta reagují na tvou
jízdu, takže když jim zablokuješ cestu, můžou se zpozdit. Při restartu se
obnoví i zaparkované vozy. Bez dat silnic nebo MHD se jede jen trénink.

Od startu počítají stopky, oba duchové, záznam i provoz stejný čas jako
fyzika auta. Při záseku načítání tak soupeř neujede. Skutečné zastavení
auta se do času počítá. U starších záznamů se při přehrávání zmírní některé
výpadky mezi úseky plynulé jízdy. Uložená trasa a výsledný čas zůstávají stejné.

Zlatý duch automaticky kopíruje tvou nejlepší jízdu za posledních 30 dní
v tomto prohlížeči. Přes **E** ho můžeš skrýt. Při restartu se nový rekord
použije hned, i během ukládání. Tréninkový čas zůstává jen do odchodu ze závodu.

Po dojezdu zvol **Vyzvat kamaráda**. Odkaz `#dubina/<id>` otevře konkrétní
jízdu. Modrý duch soupeře může jet současně se zlatým. Oba jsou průjezdní.
Výsledek zůstane dostupný 30 dní. Žebříček ukazuje 20 nejlepších jezdců
a tvůj osobní rekord v tomto prohlížeči. Přezdívka není ověřený účet.
Bez připojení k serveru lze trénovat bez zápisu výsledku.

Server v [server-city/races](server-city/races) je samostatný Worker.
Před každou jízdou vydá jednorázový identifikátor startu. V cíli kontroluje
čas, polohu, rychlost a návaznost vzorků. Fyziku na serveru nesimuluje.
Záznamy mají verzi `dubina-v1`. Změna trasy nebo třídy vozů vyžaduje
oddělený žebříček. Testy časomíry, sdílení a ukládání jsou v
[tests/dubina.test.mjs](tests/dubina.test.mjs).

## Mapová data

Hotová data jsou v `public/data/regions/cz/`. Není potřeba nic importovat
při běžném hraní. Pro obnovu dat slouží `npm run fetch-world` s volitelným
`-- --refresh` pro nové stažení OSM. Zdrojová data a mezivýsledky vyžadují
několik GB volného prostoru. Formát, postup pro další země, omezení
a testy popisuje [národní mapa](docs/COUNTRY-MAPS.md).

## Data a licence

- Mapová data © [přispěvatelé OpenStreetMap](https://www.openstreetmap.org/copyright)
  (ODbL), [český výřez Geofabrik](https://download.geofabrik.de/europe/czech-republic.html)
  ze 17. 12. 2026. Okrajové dlaždice zahrnují i přesah zdrojového výřezu.
- Podkladová data © ČÚZK, DMR 5G, DMP a Ortofoto ČR. Ortofoto se načítá
  samostatně přes WMS podle nastavení hráče.
- [Plodiny na české mapě](docs/CROPS.md) vycházejí ze zákresů
  [LPIS, Ministerstvo zemědělství ČR](https://mze.gov.cz/public/portal/mze/farmar/agrigis-mapovy-a-datovy-portal-mze/data-z-lpis-ke-stazeni)
  k 1. 8. 2026. Hra simuluje růst, kvetení a sklizeň.
- [Bazény v české mapě](docs/POOLS.md) kombinují výřez OpenStreetMap
  z 20. 12. 2026, ZABAGED® a vybrané obrysy z Ortofota ČR u Brozan.
  © ČÚZK, 2026, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/).
- Výšky v okrajových mezerách pocházejí z [Mapzen Terrain Tiles](https://registry.opendata.aws/terrain-tiles/)
  (18. 12. 2026). Evropská data byla vytvořena s využitím dat a informací
  programu Copernicus financovaného Evropskou unií (EU-DEM). Rakouský model
  © offene Daten Österreichs (DGM Österreich). Globální GMTED2010 a SRTM
  poskytla USGS. [Úplný přehled zdrojů](https://github.com/tilezen/joerd/blob/master/docs/attribution.md).
- Podlažnost a tvary střech v Praze, datový podklad © IPR Praha.
- Pro kontrolu hranic mřížky slouží [Natural Earth 1:10m](https://www.naturalearthdata.com/downloads/10m-cultural-vectors/10m-admin-0-countries/).

## Architektura

[Historie architektury](ARCHITECTURE.md) popisuje index objektů, načítání okolí,
kolize, síť silnic, dopravu a vykreslování. Aktuální datový formát a postup
obnovy najdeš v [národní mapě](docs/COUNTRY-MAPS.md). Česká souřadnicová
soustava zůstává v metrech od hlavního nádraží v Pardubicích.
