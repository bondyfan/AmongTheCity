# Maison Sélène

Fiktivní podnik v regionu `be-liege` stojí na bezejmenném domě v herních datech pro Rue Varin. Konce průčelí v `site.js` patří k dlaždici `0_-30`. V režimu pro vývojáře lze přijít ke dveřím pomocí `?region=be-liege&devmode&tp=2451.74,-143647.33,-47.84` při hře jednoho hráče. Klávesa E nabídne vstup. Esc nejdřív zavře případný panel. Tlačítko Odejít na ulici funguje i během scény.

## Původ a vlastnictví prostředků

Zdroj je finální vlastní export `abi/public/index.html` shodný s `abi/room.html` a `Frank-Wild-sex-hotel.html` (SHA-1 `56546e7e712646f0f8937e7a6cc49b1eae56f597`). Několik generací souborů v hotel, arc, luna a abi obsahuje různě staré části. Čísla řádků níže patří ke stejnému finálnímu exportu po úpravách pokojů a navigace.

| Modul | Zdroj |
| --- | --- |
| actors.js, interior.js | makeWoman (3971), makeMan (4142), makeInterior (3180), výbava podle pokoje |
| contact.js, plume.js, room.js | makeLunaImpact (1951), makeLunaContact (2588), makeLunaTail (2099), makeLunaTap (2318), deformace, pohyb a kamery |
| mix.js | makeHotelMix (2741), makeHotelTalk (8212) |
| occlusion, skin, rig, guestRig | původní bajty z řádků 1585, 1665, 5670 a 5671 |
| mix1.bin, voices.bin, dialogue.json | zvuková banka z řádku 2743, PCM všech 14 replik z řádku 8213 v původním pořadí, popis s bajtovými offsety |

V pokoji se počítá v centimetrech. Město používá metry a opačný směr osy Z pro pohled postavy. V salonu mají návštěvníci oblečené městské postavy. Soukromá scéna používá výhradně smyšlené dospělé role se stylizovanými obličeji. Nepoužívá portréty konkrétních osob ani modely hráčů z ulice.

`visit.js` spravuje vstup, potvrzení věku a ukončení. Import `session.js` i načtení binárních dat následují až po potvrzení. Město vlastní canvas, renderer, časování, AudioContext i veřejnou polohu. Každá návštěva má vlastní scénu, zvukovou větev a seznam funkcí pro úklid. Městské postavy se uvolňují přes jejich dispose před uvolněním prostředků pokoje.

## Společná návštěva

Oba hráči si zvolí stejný pokoj a zaškrtnou Společný salon s hráči. Salon je otevřený více návštěvníkům. Pozvánku ke společné poloze mohou potvrdit jen dvě mužské herní postavy. Pozvaný má vlastní možnost odmítnout. Přijetí přiřadí zvoucímu roli Luca, pozvanému Noého. Oba ovládají pauzu, rychlost a rytmus, pohled i hlasitost si nastavují každý zvlášť. Ukončení kterýmkoli hráčem vrátí dvojici do salonu. Při odchodu na ulici se do salonu vrací jen druhý hráč.

`party.js` využívá adresované události existujícího serveru. Pro nalezení dalších návštěvníků posílá u dveří obecný dotaz bez čísla pokoje. Až společné návštěvě stejného pokoje patří vnitřní souřadnice. Pozvánka má vlastní identifikátor a platí jen pro dané dvě návštěvy. Ovládání přijímá pouze dvojice. Čas přehrávání odvozují oba klienti z hodin serveru. Při ztrátě spojení nebo skrytí karty se párový režim ukončí. Server ukládá jen pozici na ulici.

## Ověření

- `node --test tests/varin.test.mjs tests/varin-party.test.mjs` ověří místo, vstup, data, zvukové události a pravidla párování.
- `tests/varin-game.mjs` je samostatný lokální test tří klientů. Používá stejnou sadu nástrojů jako `server-city/worker/test/game.mjs`. Nastav VITE_ORIGIN na běžící lokální Vite na 127.0.0.1, WRANGLER na lokální program a PLAYWRIGHT_MODULE na vstupní soubor playwright-core. Spusť `NODE_OPTIONS=--max-old-space-size=3072 node --test tests/varin-game.mjs`. Volitelný MP_REPORT určuje existující složku pro oblečený náhled salonu. Test si spustí vlastní lokální Worker a zavře vlastní prohlížeč.
