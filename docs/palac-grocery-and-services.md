# Palác Pardubice – potraviny, gastro, další prodejny a služby

Kontrola podkladů 21. 12. 2026. Výchozí revize hry `12d8b71`. Větev pokrývá 57 ze 106 záznamů [obchodů a gastronomie](https://www.palacpardubice.cz/obchody-gastro/) a všech 30 záznamů [služeb a zábavy](https://www.palacpardubice.cz/sluzby-zabava/). Celkem 86 nových úprav. Sedmaosmdesátou položkou je už samostatně modelované COCO v 1. patře. Jeho zkosená výloha, interiér i kolize zůstávají v `js/palac/coco/`.

## Co je doložené

[Mapa](https://www.palacpardubice.cz/mapa-obchodu/), [geometrie pater](https://www.palacpardubice.cz/map-data.php?tenant=palacpardubice), [číselník jednotek](https://www.palacpardubice.cz/json-stores.php) a veřejné profily určují názvy, patro a druh provozovny. Herní soustava a obdélníky pocházejí z [revize pater](palac-floors.md). Po převodu souřadnic popsaném v této revizi jsem u 84 položek porovnal střed čela z `front()` s nejbližší hranou příslušného polygonu ve stejném podlaží. Vzdálenosti k hraně po zaokrouhlení na centimetry vyšly pro Tesco 0,08 m, dm, DATART a KNIHY DOBROVSKÝ po 0,05 m a KFC 0,01 m. Nejde o měření os dveří v budově. Nejvýraznější rozdíly mají Element Gyms (4,67 m) a Dr.Max (1,78 m). [Element Gyms](https://www.palacpardubice.cz/sluzby-zabava/element-gyms/) má zachovaný vlastní přístup od ulice.

- [Tesco](https://www.palacpardubice.cz/obchody-gastro/tesco/) uvádí ovoce, zeleninu, pečivo, mléčné i masné výrobky a přízemí. Model má oddělené nízké bedny, patrové stojany na pečivo, osm značených řad s čely a příčnými uličkami, chladicí stěny, pokladny s pásem, samoobslužnou zónu a košíky. Počet pokladen, značení a rozmístění jsou herní návrh.
- [Benji’s Market](https://www.palacpardubice.cz/obchody-gastro/benjis-market/) uvádí koblihy a pečivo, [Yo!](https://www.palacpardubice.cz/obchody-gastro/yo-yogurteria/) mražený jogurt a [CACTUS](https://www.palacpardubice.cz/obchody-gastro/cactus-food/) mexickou kuchyni. Typ kuchyně se promítá do ilustrací menu, vystavených jídel a vybavení pultů.
- U Tchiba zůstává herní ID 48, polygon 614. Popisky 161 a 162 ustupují profilům Ploom a Yo! Yogurteria. [Bar Fumé](https://www.palacpardubice.cz/obchody-gastro/bar-fume/) je parfumerie a patří do druhé větve. ADORIO prodává mimo jiné bytové vůně, [Pepco](https://www.palacpardubice.cz/obchody-gastro/pepco/) také zboží pro domácnost. dm je drogerie. Kód vybírá provozovny výslovně podle ID, bez změn společných kategorií.
- Pro DHL, skříňky, Levandulomat a značku [bankomatů](https://www.palacpardubice.cz/sluzby-zabava/bankomaty-v-palaci/) byly použity polygony 386, 390, 392 a 387. Souhrnný profil bankomatů má ve hře jedno stanoviště. [Infostánek](https://www.palacpardubice.cz/sluzby-zabava/infostanek-palac-pardubice/) a [Kartičkomat](https://www.palacpardubice.cz/sluzby-zabava/kartickomat/) nemají jednoznačný polygon, [hřiště](https://www.palacpardubice.cz/sluzby-zabava/detske-hriste/) má jen bod. Zůstávají na stávajících pozicích. [PANORAMA](https://www.palacpardubice.cz/obchody-gastro/panorama-caffe-bar/) je ve 2. patře podle mapy a pole Umístění. Cinema City má nadále jeden ukázkový sál.

Veřejné plány neurčují přesné interiéry. Barvy materiálů, písma, ilustrace, regály, osvětlení, průhledy, členění pokladen i názvy oddělení jsou autorská stylizace. Vše vzniká lokálně z geometrie a kresby na plátno, bez fotografií, stažených log, cenových údajů či externích požadavků.

## Přehled úprav

| Podlaží | Provozovny a služby |
| --- | --- |
| −1 (5) | alzaBox, DHL Locker, Automyčka Palác, Z-BOX, Kartičkomat |
| Přízemí a venek (51) | Tesco, MINIT Bakery, Benji’s Market, Ráj sýrů, Veselá Veverka, Yo! Yogurteria, Fruitisimo, POP Bubble Tea, Oxalis, Vinofol, NUTREND, Tchibo, Café Level, Starbucks, PetCenter, Holandské květiny, ADORIO, Flying Tiger Copenhagen, Nanu-Nana, Albi, McPen, dm, Dr.Max, FOKUS optik, GrandOptical, CEWE, Smarty.cz, Mobil Pohotovost, iWant, O2, T-Mobile, Vodafone, MobilCare, Kamalion, GECO, Don Pealo, iQOS, Ploom, FORTUNA, Tipsport, mBank, Air Bank, Tourist centrum, ViVi, Infostánek, Bankomaty v Paláci, BITCOINMAT, Zákaznické skříňky, Levandulomat, DOBIJMAT, Dětské hřiště |
| 1. patro (26 nových) | DATART, SPARKYS, Pepco, ETA, KNIHY DOBROVSKÝ, ORION, TESCOMA, SCANquilt, Erotic City, Blue Style, TUI, MONETA Money Bank, EuroNails, Myšákovo, Costa Coffee, Sakura's Running Sushi, Burger King, Mix Grill, CACTUS Food, UGO FRESHBAR, Royal Tea, Satyam, PHOlẽvka, KFC, Prima Bašta, U bílého koníčka |
| 2. patro (4) | Element Gyms, Kongresový sál, PANORAMA Caffe – Bar, Cinema City |

## Integrace a ověření

Jediné dva zásahy ve sdíleném `js/palac/shops.js` jsou import `retail` a podmíněný návrat ze `shop()` hned za větví COCO. Po sloučení lze nezávislý modul ostatních obchodů zavolat před nebo za tímto řádkem, pokud respektuje rozdělení ID. Zvlášť pozor na 90, 126, 165 a 196. `units.js`, plán, nabídky, fyzika, načítání a obecné materiály se nemění.

`js/palac/retail/catalog.js` přiřazuje ID. `fixtures.js` překládá lokální metry do soustavy Paláce, `front.js` zachovává původní průchody a prosklení. `atlas.js` přidává do existující dávky jediný materiál pro potištěné plochy, sdílený všemi jednotkami. Textura 2048 × 2048 se sestaví jednou při načtení a uvolní přes `Batch.dispose()`. Nejsou potřeba světla scény ani aktualizace v každém snímku. Plné i snížené detaily používají shodné kolizní obálky. Nízká úroveň redukuje zejména členění výrobků, lišty, počty stran a drobné vybavení.

- `node --test tests/palac*.test.mjs tests/interiors.test.mjs` prověřuje mimo jiné fyzický průchod a zařazení podle pater. Nové testy ověřují též rozsah textur, obálky obou úrovní detailu a volné příčné i podélné cesty v Tescu.
- `npm run dev` → `/?devmode&tp=990,-517,68` → Volná hra → Pardubice. Vchod z Palackého je u lokálního bodu (49, 2). Pro scénu s Tescem pokračovat k (46,45 / 40,3), odbočit vlevo a projít středem pokladen. Ve srovnání lze použít místní bod (39,2 / 40,3) pro pohled vlevo na ovoce a vpravo na pečivo. Nad touto částí centra jsou DATART a SPARKYS, východně od nich KNIHY DOBROVSKÝ.
