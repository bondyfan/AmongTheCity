# Palác Pardubice, dispozice a přestupy

Kontrola veřejných podkladů 21. 12. 2026. Výchozí místo je Masarykovo náměstí v Pardubicích, `?devmode&tp=990,-517,68`. Uvnitř jdi za infostánek k šikmým eskalátorům. Po výjezdu do 1. patra se dej vlevo podél skla a hledej černý nápis COCO vedle Costa Coffee. K filmu jdi dlouhou pasáží k Dr.Max, vyjeď k restauracím a pokračuj dalším párem u KFC. Do bývalého Prioru vede kolmá větev k Tescu. Výtahy reagují na E u dveří.

## Jak byl plán přenesen

- [Mapa centra](https://www.palacpardubice.cz/mapa-obchodu/), její [geometrie](https://www.palacpardubice.cz/map-data.php?tenant=palacpardubice) a [adresář provozoven](https://www.palacpardubice.cz/json-stores.php) umožňují porovnat obrysy obchodů, podlaží a polohu spojení. Přednost mají hrany polygonů před umístěním loga. Mapové značky na sousedních podlažích se někdy liší i o několik metrů.
- Herní soustava zůstala stejná. Osa u běží podél Palackého od Prioru k náměstí, přibližně 11,31° severně od východu. Osa v míří kolmo ke kinu. Pro lokální kontrolu je bod 15,76697557763° E, 50,03604730738° N přiřazen k (−9 / 0). Herní převod zeměpisných souřadnic je v tomto bodě vzdálený asi 0,31 m. Při převodu rozdílů délek a šířek jsem použil 71 640 a 111 230 m na stupeň a otočení podle `C` a `S` v `plan.js`. V porovnání jsou body zaokrouhlené na desetiny metru.
- Plášť respektuje tři původní objekty městské dlaždice a jejich průchozí vstupy. Podkladové obálky 28, 20 a 263 včetně zázemí se od něj liší. Východní výstupek u Starbucks začíná v mapě kolem v = 118 v přízemí a v = 129 v obou patrech, ve hře na 119 a 129. Na druhém patře se západní křídlo láme u (21,8 / 57,1). Ve hře je roh u (22 / 57), konec křídla je zkrácen na v = 63 místo mapových 66,5. Krajní bod horního plánu u = −17,6 je mimo stávající plášť, jehož kraj je −9.
- Mezi Oxalis a Under Armour je v modelu 7,8 m od čela k čelu. Nad nimi je mezi JOLLEO a Vermont 14,5 m včetně otvoru širokého 7,1 m. Skutečná volná šířka u stánků, sloupů a zábradlí je menší. Mosty dlouhé galerie v modelu přerušují otvor na v = 53–57, 81–85 a 101–105. Jejich poloha, přesný tvar světlíků, průměr kruhu 16,3 m a všechny podlažní výšky jsou odhady.
- Při porovnání středu čela z `front()` s nejbližší hranou odpovídající mapové jednotky je do 0,5 m od hranice 118 ze 130 pozic, původně 55. Průměrná vzdálenost k hraně klesla z 0,80 na 0,18 m. Porovnání zahrnuje i stánky a skříňky, vynechává infostánek, hřiště a suterén. Vazby mimo shodná čísla jsou 48 → 614, 197 → 198, skříňky → 390, Levandulomat → 392, bankomaty → 387. Jde o shodu s použitou předlohou. Metrika nezjišťuje polohu skutečných dveří ani shodu celého obvodu. Největší rozdíl zůstal u Element Gyms (4,7 m). Dále se liší zejména PANDORA, Dr.Max a PANORAMA.
- [COCO](https://www.palacpardubice.cz/sluzby-zabava/coco-barbershop/) má jednotku 181 v 1. patře, rozsah u = 139,4–147,4 a v = 0–9,8. Výloha míří do atria, šikmá hrana se u čáry 570 potkává s bodem (144,3 / 8,2). Obdélník v `units.js` je obálka pro společný adresář. Vlastní fasádu a zařízení řeší modul COCO. Šikmé výlohy Sephora, Intimissimi a Vermont navazují na zjednodušené obdélníkové moduly.

## Spojení

V tabulce je první bod dolní nástup a druhý horní výstup v herních metrech (u / v). Čísla ve sloupci mapa jsou identifikátory objektů na příslušných podlažích. Délka je vodorovný průmět včetně nástupů.

| Místo | Patra | Mapa | Herní osa zdola nahoru | Délka v mapě dole / model | Šířka modelu |
| --- | --- | --- | --- | --- | --- |
| Tesco | 0 → 1 | 144 / 244 | (49,9 / 33,7) → (49,9 / 48,6) | 15,0 / 14,9 m | 3,4 m |
| GrandOptical, větev k Prioru | 0 → 1 | 147 / 245 | (97,6 / 19) → (82,2 / 19) | 16,2 / 15,4 m | 3,3 m |
| Hlavní atrium | 0 → 1 | 154 / 246 | (157,3 / 19,7) → (143,1 / 26,9) | 16,0 / 15,94 m | 3,4 m |
| Dr.Max, gastro | 0 → 1 | 166 / 247 | (146,4 / 124,6) → (146,4 / 141,4) | 16,4 / 16,8 m | 3,5 m |
| KFC, Cinema City | 1 → 2 | 259 / 278 | (151,1 / 146,9) → (151,1 / 157,2) | 9,8 / 10,3 m | 3,6 m |
| Východní schodiště | 0 → 1 → 2 | 378 / 379 / 383 | u = 167,75 a 169,6, v = 22 → 30,9 → 22 | jen body / 2 × 8,9 m | 1,7 m na rameno |

U všech spojů je zachováno herní převýšení 5,2 m na patro. Plán neposkytuje řez, polohy hřebenů, stranu provozu pásů ani výšku nástupu. Směr sklonu vychází z polohy návazných cest a fotografií. Při pohledu zdola jede pravý pás nahoru. To je herní volba. Stupně jsou sdružené do jednoho objektu `InstancedMesh`, boční skla a madla sledují sklon.

- U hlavního vstupu má pás v mapě přibližně směr (−2 / 1). Osa obou pásů v modelu prochází středem atria, horní hrana je seříznutá do rovné podesty. U GrandOptical je vyznačená šířka jen 2,3 m. Dva průchozí pásy mají ve hře dohromady 3,3 m.
- Střed horní značky 278 u kina je vůči dolnímu 259 posunutý přibližně o 4,1 m na západ a 7,3 m směrem ke kinu. Ve hře určuje osu dolní polygon, nahoře cesta uhýbá k pokladnám. Není prokázáno přesné provedení podesty. Dvě ramena schodů u náměstí a otočení na podestě jsou rekonstrukcí podle tří bodů.
- Výtah u náměstí (165 / 29) obsluhuje −1 až 2, u parku (121 / 136,1) a v Prioru (59,9 / 48,6) −1 až 1. Kinosál má spoj (139,9 / 167,8) z 1. patra, posilovna vlastní spoj (4 / 6) z ulice. Podkladem jsou značky 137, 377, 405, 406, 413, 381, 382 a 624. Svislé sjednocení, přesné dveře a zastávky jsou zčásti odvozené. U posilovny má přednost funkční vstup z ulice. Vedlejší schodiště 621–623 nejsou doložená jako veřejné trasy.
- Značka schodiště 404 u CCC v přízemí nemá protějšek v 1. patře. Původní spoj nahoru zde proto není. [Popis bankomatů centra](https://www.palacpardubice.cz/sluzby-zabava/bankomaty-v-palaci/) zmiňuje Lobby D a eskalátory do garáží u GrandOptical. Podzemní objekty 75 a 79 se nedají oba spolehlivě spojit s půdorysem přízemí. V této revizi je přístup do [suterénu](palac-garage.md) z pasáže pouze výtahy.

## Obrazové podklady

- [LOXIA, hlavní atrium](https://www.loxia.cz/projekt/atrium-palac-pardubice) a [pohled přes balustrádu](https://www.loxia.cz/wp-content/uploads/pardubice-12.jpg) ukazují šikmé rameno u Intimissimi, světlé kruhové okraje, dřevěný podhled, prosklení a posezení.
- [HERZ, fotografie pasáží](https://www.herz.cz/reference/palac-pardubice) ukazují vazbu Tesca na most, strop nad obchody a světlík. Doplňují je profily [Tesco](https://www.palacpardubice.cz/obchody-gastro/tesco/), [DATART](https://www.palacpardubice.cz/obchody-gastro/datart/) a [SPARKYS](https://www.palacpardubice.cz/obchody-gastro/sparkys/).
- [MYS, Pardubice Mall](https://m-y-s.com/Pardubice-Mall) a [starší fotografie u GrandOptical](https://www.grisom.cz/data/_reference/full/49_51b2025f47a42.jpg) sloužily pro tvar střechy, závěsná svítidla a vzájemnou polohu ramen. Současné provozovny vycházejí z adresáře včetně [KFC](https://www.palacpardubice.cz/obchody-gastro/kfc/), [PANORAMA](https://www.palacpardubice.cz/obchody-gastro/panorama-caffe-bar/) a [Cinema City](https://www.palacpardubice.cz/sluzby-zabava/cinema-city/).
- Z videí byly dostupné veřejné náhledové sekvence [otevření nové části](https://www.youtube.com/watch?v=tvkEXZyQluU), [Čokoládového festivalu](https://www.youtube.com/watch?v=6RwZJzRecEA) a [Black Friday](https://www.youtube.com/watch?v=3bxscHoNcY0). Sloužily ke kontrole mostu a orientace atria. Souvislé přehrávání nebylo dostupné, rychlost ani aktuální směr pásů z nich nelze určit.

## Kontrola

`node --test tests/palac*.test.mjs` zahrnuje propojení prodejen, výtahů a východů, oba směry na obou drahách, podesty, průchod podél oblouku k COCO, otvory, zásahy do skel, cesty návštěvníků i souběžné testy COCO a garáží. Základní kontrola dosahu obchodů používá síť s krokem 0,5 m a samostatné průchody dveřmi. Testy pater kontrolují obě úrovně detailů.

V lokální hře jsem prošel všech pět dvojic eskalátorů a obě ramena schodiště oběma směry. Ověřil jsem také pět výtahů, průchod do Tesca, cestu z atria do COCO a zpět i přestup přes KFC k pokladnám kina na nízké kvalitě. Start jednotlivých tras a pohled byly nastavené vývojářsky, pohyb a volby proběhly přes běžné ovládání. Po odchodu a návratu přes Masarykovo náměstí jsem vynutil i odpojení celé oblasti přesunem hráče a ověřil nové načtení.

V prvním opakování se postava zachytila o spoj skleněných panelů v bodě (142,1 / 25,78). Po zaoblení kolizního kontaktu jsem stejnou trasu zkontroloval ve hře a v regresním testu ve třech délkách kroku. Ve výsledné sadě z 21. 12. 2026 prošlo 25 testů Paláce a dalších 15 z `tests/interiors.test.mjs`.
