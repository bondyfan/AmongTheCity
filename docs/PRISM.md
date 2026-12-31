# Pouliční dealeři a vidiny

Na mapě M přibliž město. Fialová kapsle ukazuje aktuální polohu. Stejná značka se objeví na minimapě a nad postavou. Pěšky se přibliž do 3,3 m, stiskni E, vyber počet kusů a potvrď celkovou cenu. Při hře jednoho hráče na tebe postava počká. V multiplayeru dál sleduje společnou trasu. Pokud postava odejde víc než 8 m nebo zmizí za zdí, nabídka se zavře.

LSD je fiktivní herní položka. V realistickém režimu stojí 420 herních Kč, ve volném režimu platí běžné pravidlo hry pro bezplatné nákupy. Do tašky se vejde devět kusů. Celá objednávka se strhne najednou. Krátký záběr z první osoby ukáže předání papírku z ruky do ruky. Otevření tašky animaci přeruší a předmět zůstane uložený. V tašce pod I vyber pěšky jednu ze tří úrovní a stiskni **Použít**. Všechny úrovně spotřebují právě jeden kus. Jeden kus spustí 90 sekund stylizovaných vidin. Prvních 11 sekund intenzita stoupá a posledních 25 sekund klesá. Klávesa 9 mění intenzitu, 0 ukončí efekt ihned. Obojí je dostupné i v tašce. Při systémové předvolbě omezení pohybu začíná efekt ztlumený.

Množství se ukládá společně s peněženkou při obvyklém autosavu a převáží se s ní mezi regiony. Opuštění před kontrolním bodem vrací obě hodnoty do posledního uloženého stavu. Aktivní efekt se nikdy neukládá ani neposílá do místnosti. Nákup nemění zásoby ostatních hráčů. Ovládání telefonu a prodejce zbraní zůstávají samostatné.

## Jak se mění ulice

**1 · Vlny** zachovávají původní efekt. Asfalt a dlažební kostky se vlní v barevných vrstvách. Na dlaždicích a podlahách vyrůstají pohyblivé buňky, na fasádách oblouky. Koruny stromů se rozevírají, domy mění siluetu a po obloze přecházejí světelné pásy. Značení na silnici má vlastní světlou barvu. Klávesa 9 sníží pohyb i kresbu na 28 %.

**2 · Vír** přidává spirálu na obloze, barevné vlny na površích a prostorové střepy, které stoupají kolem hráče.

**3 · Kolos** mění oblohu a zabarvení města. Podívej se nad střechy. Postava se objeví třikrát. Pokaždé je větší a pro každou ruku si hledá budovu zvlášť. Pokud v okolí vhodná střecha není, ruka zůstane ve vzduchu. Při každém novém výstupu se poloha vybere podle směru pohledu. V průběhu výstupu se pohybuje hlava, tělo zůstává na místě. Skutečné překážky mohou zakrýt výhled.

Zvuk `paper_exchange.mp3` spojuje čtyři samostatné ruchy z ElevenLabs Sound Effects API v3. Při natažení ruky šustí rukáv, v čase 0,96 s se setkají dlaně a předání doprovází posun a přehnutí papírku. Hra přehrává jedinou dvousekundovou stopu. V `scripts/gen-sounds.mjs` je pod názvem `paper_exchange` také pokyn pro případné vytvoření alternativy v jednom záběru.

V `js/prism/patterns.js` se vrcholy posouvají až po výpočtu animace a polohy instance. Kresba vychází z polohy před deformací. Budovy používají souřadnice světa vůči pevnému bodu, postavy a karoserie vlastní souřadnice, stromy polohu vůči kmeni a obloha směr pohledu. V dálce efekt slábne. Kolize, navigace a poloha postav zůstávají stejné. U velmi hrubých modelů se mohou oddělit hrany sousedních ploch.

`js/prism/materials.js` při vykreslování hlavní kamery dočasně vybírá varianty materiálů. Původní objekty, textury a podklady pro stíny zůstávají ve scéně. HUD, značky, přídavné světelné vrstvy a většina vlastních shaderů jsou vynechané. Z vlastních shaderů mají efekt obloha a vnitrozemská voda. Během prvních sedmi sekund vzniká nejvýše jedna nová varianta na snímek, aby se rozložila první příprava na GPU. I tak může při nástupu dojít ke krátkému zadrhnutí. `finally` obnoví vykreslování po každém snímku. Uvolnění původního materiálu při načítání mapy odstraní i jeho variantu. Ukončení efektu uvolní všechny zbývající varianty.

## Rozsah mapových dat

V každé doložené obci je jeden dealer. Od 20 000 obyvatel jsou dva. I ve starších datech s více trasami hra používá jen první jednu nebo dvě trasy podle pořadí průzkumu. Počty obyvatel pocházejí z místního herního seznamu sídel, mohou být starší.

* ČR má v indexu 6 254 obcí a 6 313 aktivních tras. Základem je kód a polygon z [ČÚZK, RÚIAN, vrstva Obec](https://ags.cuzk.gov.cz/arcgis/rest/services/RUIAN/MapServer/12), stav stažený 20. 12. 2026 místního času, bez vojenských újezdů. Stejnojmenný bod města, městečka, vesnice či osady musí ležet v daném polygonu. Čtvrti a městské části nepřidávají místa. Pro složené obce bez shody se uvnitř vybírá sídlo jen jako výchozí bod trasy. U 35 obcí chybí odpovídající populace. Pardubice s kódem 555134 mají 88 520 obyvatel a dva dealery. Dvoje Sezemice mají rozdílné kódy a polohy.
* Okolí Lutychu má 15 samostatných obcí z [přehledu provincie](https://web.provincedeliege.be/communes), 23 aktivních tras. Jde o výběr jednoznačných sídel na výřezu mapy. Příslušnost trasy k obci se tam odhaduje podle středu, hranice výřez neobsahuje. Na Mahé má jednu trasu Victoria bez populace. Floridská mapa obsahuje jen areály a další místní body, proto tam trasy nejsou.
* Podklad ulic a sídel je z herních dat © [přispěvatelé OpenStreetMap](https://www.openstreetmap.org/copyright), ODbL 1.0. Trasy jsou fiktivní.

## Reprodukce průzkumu

Skript `scripts/survey-prism.mjs` přijímá stránky GeoJSON ze služby uvedené výše. Použitá cesta je `12/query` s parametry `where=statuskod<>1`, `outFields=kod,nazev,statuskod`, `outSR=4326`, `geometryPrecision=5`, `maxAllowableOffset=0.00013`, `orderByFields=kod`, `resultRecordCount=1000`, `resultOffset=0, 1000, …, 6000` postupně a `f=geojson`. Spuštění `"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=4096 scripts/survey-prism.mjs cesta/obce*` zapíše pouze regionální soubory prism.json. Řádek obsahuje kód, název, počet obyvatel či null a seznam lomených čar v souřadnicích hry. Číselné identifikátory mimo ČR jsou lokální pro oblast.

Průzkum preferuje pěší cesty, v místech bez vhodného chodníku hledá volný pás podél místní komunikace. Kontroluje celé úseky proti ploše budov, vodě, tokům, železnici, vozovkám, oplocení, stromům a vybavení z okolních dlaždic. U restaurací a kaváren ponechává rezervu pro předzahrádky. Hranice českých obcí kontroluje v bodech vzdálených nejvýš přibližně čtyři metry. Zjednodušení trasy po kontrole má toleranci 9,5 cm. Lokálně přidané objekty, procedurální dekorace, výškové změny a vozidla mimo silnici mohou způsobit kolizi. NPC nemají vlastní boj ani dynamické vyhýbání.

Každá postava má vlastní úsek dlouhý do 180 m. Při každém obratu se z identifikátoru a čísla průchodu volí koncový bod, rychlost a pauza. Poloha je funkcí společného času worldT. Jen okolí hráče dostává těla (do 190 m, uvolnění za 245 m). Velká mapa dotazuje prostorový index a při oddálení pod 0,1 CSS pixelu na metr značky schová. Na vzdálenost pod 48 m je vidět symbol nad hlavou.

## Kontroly

Před každou kontrolou ověř volný slot přes `"$HOME/.local/bin/atc-heavy" --status`.
Pro počet postav a shodu jejich poloh na obou mapách stačí následující dvě kontroly.

```sh
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=2048 --test --test-concurrency=1 tests/prism.test.mjs
"$HOME/.local/bin/atc-heavy" --status
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=2048 --test --test-concurrency=1 --test-name-pattern='street bodies' tests/prism-scene.test.mjs
```

Herní zkoušky patří pouze do WebGPU s ověřením aktivního rozhraní.
Následující starší postupy vyžadují stejný spouštěč a jednu stránku hry na úlohu.

* `PRISM_LEVELS=1 node tests/prism-browser.mjs` ověří v Pardubicích zamítnutí drahého nákupu, nákup tří kusů, průběh předání a všechny úrovně. Při zachycení vybraných okamžiků pozastaví hodiny gesta a efektu, čas okolního světa běží dál.

* `node --max-old-space-size=4096 --test --test-concurrency=1 tests/prism*.test.mjs` kontroluje data, pohyb, dvojí akce, uložení, 3D postavy i uvolnění prostředků. Headless test scény používá skutečné modely Three bez WebGL, zástupné DOM a renderer.
* `node --max-old-space-size=4096 tests/prism-browser.mjs` spustí v Chromu realistickou volnou hru. Používá Playwright Core (lze zadat cestu PLAYWRIGHT_MODULE). V Pardubicích a Ostřešanech přemístí hráče a použije kontrolní bod v testovací hře. Měří 5 sekund před použitím, celý nástup včetně nejdelší prodlevy mezi snímky a 5 sekund během vrcholu. Potom přeskočí ke konci časovače. Snímky a měření zapisuje do PRISM_OUT, jinak do dočasné složky. Volba `PRISM_REALTIME=1` přidá celý průběh 90 sekund bez zrychlení.
* `tests/prism-room.mjs` využívá lokální Worker a dva oddělené klienty v Chromu. Přijímá cesty PLAYWRIGHT_MODULE a WRANGLER shodně s testy místností. S `PRISM_PROTOCOL=1` ověří připojení dvou klientů přes WebSocket, společný čas, pozice a oddělené peněženky bez spuštění prohlížeče.
