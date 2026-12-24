# Vlaky ve volné hře

`services.js` řadí spoje na načtené koleje poblíž stanic podle vybraných směrů a zastávek. Na průběžných kolejích se střídají i spoje, které nezastavují. Časy, zrychlení a četnost příjezdů jsou herní. R Pardubice – Praha používá dál vlastní hodiny a pravidla jízdenek z `express.js`. Na ostatních spojích zůstává původní režim běžného vlaku. Regionální provoz využívá původní tři vozy. Během příběhu má zvuk vlastního vlaku na starosti prolog.

## Předlohy spojů

- [ComfortJet a railjet na lince Praha, Pardubice, Brno](https://ceskedrahy.cz/tiskove-centrum/tiskove-zpravy/z-brna-do-prahy-uz-15-railjetem-nebo-comfortjetem-prime-vlaky)
- [railjet 53 Vindobona do Grazu](https://www.cd.cz/vlak/53/10.8.2026/5433295/9.18/)
- [SC Pendolino, trať Praha, Olomouc, Ostrava](https://ceskedrahy.cz/tiskove-centrum/tiskove-zpravy/pendolino-se-vraci-na-trasu-praha-kosice-nabizi-nejlepsi-pozemni)
- [R 871 Svitava](https://www.cd.cz/vlak/871/datepart/5454333/15.40/5433295/16.40/)
- [RegioJet do Ostravy a Vídně](https://regiojet.cz/o-nas/nas-pribeh)
- [R9 přes Vysočinu](https://regiojet.cz/kam-jezdime/r9)

Modely a zvolená řazení popisují [podklady k vozům](../railfleet/REFERENCES.md). Jedna rodina může zastupovat několik spojů. Směr na tabuli vychází z předlohy, délku jízdy určuje síť v herní mapě. Provoz nečte živá data. Za hranicemi nebo na chybějících větvích hra nezaručuje průjezd do uvedené stanice. Strop rychlosti zůstává 144 km/h. Při obratu mění souprava směr bez přepřahu.

## Přístup ke dveřím

`platform.js` kontroluje ve třech uzlech použitelnou kolej, polohu nástupiště, vstupy na schodiště a sousední koleje. Každé dveře se kontrolují zvlášť. Na krátkém nástupišti lze dojít uličkou k otevřeným dveřím jiného vozu. U běžných zastávek bez ploch nástupišť se pro nástup používá odhad do 55 metrů od značky stanice, na její straně. Při změně rozměrů soupravy zkontrolujte `tests/railops.test.mjs`, zejména dveře v obou směrech, uličku na oblouku a posezení.

## Původ a nastavení zvuku

Čtyři nehudební ruchy vznikly pomocí Sound pro tuto hru 24. 12. 2026. V `public/assets/sounds` jsou po střihu a úpravě hlasitosti tři smyčky `rail_wheel`, `rail_traction`, `rail_cabin` a jednorázový rozjezd `rail_pull` ve formátu MP3. K nim se přidávají existující herní ruchy z `public/assets/last-train` s názvy `junction`, `open`, `door`, `brake`, `passenger` a `coach-pass`.

`sound.js` mění úroveň, filtr a rychlost přehrávání podle rychlosti soupravy, polohy motorových vozů, vzdálenosti posluchače a otevřených dveří. Ve voze je vypnutý vlastní Doppler. Cestující slyší jiné poměry vrstev uprostřed vozu a nad podvozkem. Hodnoty v tabulce typů jsou nastavené poslechem, bez referenčního měření skutečných vozů. Vše využívá společný zvukový kontext a ovládání hlasitosti hry.
