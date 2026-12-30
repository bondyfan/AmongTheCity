# Autobusy v Pardubicích

Ve volné hře sleduj například Masarykovo náměstí u Paláce. Ve směru od hlavního nádraží tu herní linka 16 pokračuje na Zimní stadion a končí v Dřítči. Zobrazené číslo a poslední zastávku poskytuje stávající modul `destsign.js`. Trasy jsou z místních dat hry. Časy spojů simuluje hra.

## Nástup a výstup

U stojícího linkového autobusu nebo trolejbusu přijď k pravým dveřím a stiskni **E**. Výchozím cílem je nejbližší zastávka s povoleným výstupem. Přes **Mobil → MHD** můžeš vybrat vzdálenější zastávku i změnit cíl za jízdy. Stiskem **E** během jízdy požádáš o dřívější výstup. Běžná jízda je zdarma.

Všechny tři páry dveří používají čas stání vozu. Otevření trvá 0,62 s, zavření 0,54 s. Jednou za pohyb se od nejbližších dveří ozve syknutí. Pro hru vznikly dva vlastní efekty ze zvuků vygenerovaných v Sound, `bus_open.mp3` a `bus_close.mp3`. Jejich přehrání i animace fungují také při vypnutých chodcích.

Postava počká na otevření, překročí práh a otočí se do uličky. Hra kontroluje průchod, další cestující a zbývající čas do zavření. Když je při výstupu prostřední pár obsazený, zkusí jiné dveře. Při zablokování všech východů pokračuje na další zastávku.

## Předloha a odhady

- [Vozový park DPMP](https://www.dpmp.cz/o-nas/vozovy-park/autobusy.html) a fotografie [Iveco Urbanway 12M](https://www.dpmp.cz/galerie/bus_type_cs/1576674231_cs_urba.jpg) a [Urbanway CNG](https://www.dpmp.cz/galerie/bus_type_cs/1617739949_cs_img_20210226_142123_2.jpg) ukazují bílou karoserii, nízký červený pás, černý rám čela, tvar světel, lištu nad nimi, zrcátka a polohu stěračů.
- Herní interpretace má původní 11m podvozek, nápravy a tři dvojité dveře. Rozměry detailů, záď, vybavení interiéru, odstíny a emblém jsou odhady. Čísla vozů a obsazení sedadel jsou fiktivní. Fotografie se nepoužívají jako textury.
- Přiblížení využívá stávající limit detailních kabin podle nastavení a vzdálenosti. Dva sedící cestující v zadní části jsou součástí tohoto zobrazení u vozů s počítačem řízeným řidičem. Nevstupují do počítání nastupujících chodců. Při vzdálení přebírá interiér zjednodušené zasklení.

## Výběr vozu

`js/realtransit.js` volá `scheduledPaint` pro spoj. Výběr vyžaduje síť `MHD Pardubice` a autobusový režim. Syntetické linky, regionální doprava a trolejbusy si ponechávají svůj vzhled. `js/transit/fleet.js` odvozuje ze stejného semene linky a spoje jeden ze 48 odstínů bílé vyhrazených této sadě. Číslo vozu i formát polepu závisejí pouze na tomto odstínu. Síť i uložená hra už přenášejí 24bitovou barvu. Klienti se stejnou sadou motivů dostanou shodný výsledek i po opětovném připojení. Různé spoje mohou mít shodný vzhled a evidenční číslo.

## Červená karoserie

V Pardubicích ji dostávají i trolejbusy, například na lince 5. Na odvozených a regionálních autobusových linkách se používá kratší podvozek. Vyhrazené odstíny bílé dál vybírají Urbanway s polepem.

Předlohou pro `js/transit/red.js` jsou snímky DPMP [Škoda 32Tr](https://www.dpmp.cz/galerie/bus_type_cs/1581664273_cs_32tr.jpg) a [bateriové varianty](https://www.dpmp.cz/galerie/bus_type_cs/1696965267_cs_20230713_110005.jpg). Černý rám skla, stříbrná lišta tvaru V, dělené světlomety, červené bočnice a bílý kryt na střeše jsou společné oběma herním modelům. Kratší autobus je herní varianta. Rozměry vycházejí z podvozku ve hře, znak a detaily zádi jsou autorské. Sběrače trolejbusu zůstávají na původních čepech.

Šířky a středy všech tří párů dveří čte červený model ze stejné tabulky `TRANSIT_BODY` jako jejich animace. Sedačky, madla i nízká podlaha se kreslí v blízkém detailu. Zadní dveře autobusu jsou před nápravou, u trolejbusu za ní. Zkouška `tests/transit-red.test.mjs` ověřuje obě rozmístění, volnou uličku a odkrytá kola v obou úrovních detailu. Spouští se přes `atc-heavy` jako test polepů níže.

## Změna obsahu

1. V `js/ads/campaigns.js` uprav `busRotation.coverage` (0 až 1). Hodnota 1 znamená všechny vozy, 0.5 polovinu a 0 žádný. `wide` určuje podíl dlouhých kampaní mezi polepenými vozy. Výchozích 0.375 dává 18 ze 48 vzhledů. Jde o podíly v sadě, zastoupení v jedné ulici se může lišit.
2. V `busRotation.ids` vyber aktivní kampaně podle jejich `id`. Samotná změna tohoto seznamu nemění billboardy. Zachovej pořadí položek `campaigns`, pokud má zůstat pořadí billboardů na mapě stejné.
3. Pro výměnu kampaně na obou nosičích doplň do `designs` v `js/map-props/billboard/posters.js` vlastní funkci vracející list Ink o rozměru 510 × 240. U příslušného ID nastav její klíč do `billboard`. Krátký bok a zadní pole použijí kompaktní předlohu. Pro dlouhý bok zadej výřez ilustrace `crop` jako [x, y, šířka, výška], texty `title` a `line` a barvy `ink` a `accent`. Texty jsou na opačných stranách prostřední spáry.
4. Vlastní rozvržení lze pro danou kampaň vykreslit funkcí `short(ctx,w,h,paint)` nebo `wide(ctx,w,h,paint)`. Souřadnice začínají vlevo nahoře, kresba je oříznuta do své oblasti. Funkce `paint(ctx,ink)` použije stávající vektorovou ilustraci. Po úpravě znovu načti hru. Geometrie, síťové zprávy ani data mapy se nemění.

Všechny potisky používají jeden společný atlas v materiálu bez vlastního světla a jeden samostatný mesh na autobus. Při střídání úrovní detailu zůstává připojen ke karoserii. Při nárazu se ohýbá spolu s ní a po opravě se znovu použije nepoškozená geometrie. Pravidelný úklid materiálů uvolní atlas a geometrie po odchodu posledního vozu. Motivy jsou místní a fiktivní.

## Ověření

Před každou zkouškou ověř volné místo přes `"$HOME/.local/bin/atc-heavy" --status`. Dodrž pravidla v AGENTS.md.

- `"$HOME/.local/bin/atc-heavy" -- env ATC_TRANSIT_BROWSER=1 ATC_TRANSIT_GUEST=1 node --max-old-space-size=4096 --test --test-concurrency=1 tests/premium-transit-browser.test.mjs` ověří v místní hře na WebGPU nástup přes mobil, otevření dveří v okamžiku průchodu, spuštění zvuků a výstup. Pro nástup zadními dveřmi klávesou E přidej do stejného příkazu za `env` proměnnou `ATC_TRANSIT_DOOR=1`. Vyžaduje stejný `playwright-core` jako zkouška polepů.

- `"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=4096 --test --test-concurrency=1 tests/transit-livery.test.mjs tests/transit-red.test.mjs` ověří výběr vozu, umístění a orientaci potisku, uvolnění paměti, opravu, přenos přes síťový model, displeje a interiér.
- `"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=4096 tests/transit-livery-browser.mjs <výstupní-adresář>` spustí jednu místní stránku v Chrome s WebGPU. Vyžaduje dostupný `playwright-core`, případně nastav `PLAYWRIGHT_MODULE` na absolutní cestu k jeho `index.mjs`. Uloží snímky a `run.json`. Na stejném místě porovná červený autobus s bílým vozem s polepem v téže verzi hry. Pro ověření jízdy zavede spoj z mapových dat s posunutým časem začátku a šesti sekundami navíc na první zastávce. Sleduje jeho stání a rozjezd v běžné simulaci.
