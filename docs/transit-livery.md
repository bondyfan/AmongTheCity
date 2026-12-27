# Autobusy v Pardubicích

Ve volné hře sleduj například Masarykovo náměstí u Paláce. Ve směru od hlavního nádraží tu herní linka 16 pokračuje na Zimní stadion a končí v Dřítči. Zobrazené číslo a poslední zastávku poskytuje stávající modul `destsign.js`. Trasy jsou z místních dat hry. Časy spojů simuluje hra.

## Předloha a odhady

- [Vozový park DPMP](https://www.dpmp.cz/o-nas/vozovy-park/autobusy.html) a fotografie [Iveco Urbanway 12M](https://www.dpmp.cz/galerie/bus_type_cs/1576674231_cs_urba.jpg) a [Urbanway CNG](https://www.dpmp.cz/galerie/bus_type_cs/1617739949_cs_img_20210226_142123_2.jpg) ukazují bílou karoserii, nízký červený pás, černý rám čela, tvar světel, lištu nad nimi, zrcátka a polohu stěračů.
- Herní interpretace má původní 11m podvozek, nápravy a tři dvojité dveře. Rozměry detailů, záď, vybavení interiéru, odstíny a emblém jsou odhady. Čísla vozů a obsazení sedadel jsou fiktivní. Fotografie se nepoužívají jako textury.
- Přiblížení využívá stávající limit detailních kabin podle nastavení a vzdálenosti. Dva sedící cestující v zadní části jsou součástí tohoto zobrazení u vozů s počítačem řízeným řidičem. Nevstupují do počítání nastupujících chodců. Při vzdálení přebírá interiér zjednodušené zasklení.

## Výběr vozu

`js/realtransit.js` volá `scheduledPaint` pro spoj. Výběr vyžaduje síť `MHD Pardubice` a autobusový režim. Syntetické linky, regionální doprava a trolejbusy si ponechávají svůj vzhled. `js/transit/fleet.js` odvozuje ze stejného semene linky a spoje jeden ze 48 odstínů bílé vyhrazených této sadě. Číslo vozu i formát polepu závisejí pouze na tomto odstínu. Síť i uložená hra už přenášejí 24bitovou barvu. Klienti se stejnou sadou motivů dostanou shodný výsledek i po opětovném připojení. Různé spoje mohou mít shodný vzhled a evidenční číslo.

## Změna obsahu

1. V `js/ads/campaigns.js` uprav `busRotation.coverage` (0 až 1). Hodnota 1 znamená všechny vozy, 0.5 polovinu a 0 žádný. `wide` určuje podíl dlouhých kampaní mezi polepenými vozy. Výchozích 0.375 dává 18 ze 48 vzhledů. Jde o podíly v sadě, zastoupení v jedné ulici se může lišit.
2. V `busRotation.ids` vyber aktivní kampaně podle jejich `id`. Samotná změna tohoto seznamu nemění billboardy. Zachovej pořadí položek `campaigns`, pokud má zůstat pořadí billboardů na mapě stejné.
3. Pro výměnu kampaně na obou nosičích doplň do `designs` v `js/map-props/billboard/posters.js` vlastní funkci vracející list Ink o rozměru 510 × 240. U příslušného ID nastav její klíč do `billboard`. Krátký bok a zadní pole použijí kompaktní předlohu. Pro dlouhý bok zadej výřez ilustrace `crop` jako [x, y, šířka, výška], texty `title` a `line` a barvy `ink` a `accent`. Texty jsou na opačných stranách prostřední spáry.
4. Vlastní rozvržení lze pro danou kampaň vykreslit funkcí `short(ctx,w,h,paint)` nebo `wide(ctx,w,h,paint)`. Souřadnice začínají vlevo nahoře, kresba je oříznuta do své oblasti. Funkce `paint(ctx,ink)` použije stávající vektorovou ilustraci. Po úpravě znovu načti hru. Geometrie, síťové zprávy ani data mapy se nemění.

Všechny potisky používají jeden společný atlas v materiálu bez vlastního světla a jeden samostatný mesh na autobus. Při střídání úrovní detailu zůstává připojen ke karoserii. Při nárazu se ohýbá spolu s ní a po opravě se znovu použije nepoškozená geometrie. Pravidelný úklid materiálů uvolní atlas a geometrie po odchodu posledního vozu. Motivy jsou místní a fiktivní.

## Ověření

Před každou zkouškou ověř volné místo přes `"$HOME/.local/bin/atc-heavy" --status`. Dodrž pravidla v AGENTS.md.

- `"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=4096 --test --test-concurrency=1 tests/transit-livery.test.mjs` ověří výběr vozu, umístění a orientaci potisku, uvolnění paměti, opravu, přenos přes síťový model, displeje a interiér.
- `"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=4096 tests/transit-livery-browser.mjs <výstupní-adresář>` spustí jednu místní stránku v Chrome s WebGPU. Vyžaduje dostupný `playwright-core`, případně nastav `PLAYWRIGHT_MODULE` na absolutní cestu k jeho `index.mjs`. Uloží snímky a `run.json`. K porovnání používá původní červený autobus a nový vůz na stejném místě ve stejné verzi hry. Pro ověření jízdy zavede spoj z mapových dat s posunutým časem začátku a šesti sekundami navíc na první zastávce. Sleduje jeho stání a rozjezd v běžné simulaci.
