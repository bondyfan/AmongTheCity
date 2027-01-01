# Palác Pardubice

Kontrola podkladů 19. 12. 2026. Modul `js/palac/` spojuje tři obrysy z pardubické dlaždice `0_-1`. Názvy a podlaží vycházejí z jednotlivých profilů v adresářích [Obchody a gastro](https://www.palacpardubice.cz/obchody-gastro/) a [Služby a zábava](https://www.palacpardubice.cz/sluzby-zabava/). Polohu v křídle a sousedy jsem porovnal s [mapou po patrech](https://www.palacpardubice.cz/mapa-obchodu/). Jde o stav zveřejněný centrem, bez místního šetření.

| Podlaží na profilu | Obchody a gastro | Služby a zábava | Umístění ve hře |
|---|---:|---:|---:|
| −1 | 0 | 5 | 5 |
| Přízemí | 64 | 14 | 79 včetně souhrnného profilu bankomatů |
| 1. patro | 41 | 6 | 48 včetně horní části New Yorkeru |
| 2. patro | 1 | 3 | 4 |
| Bez čísla | 0 | 2 | 1 venkovní hřiště, bankomaty započtené v přízemí |
| Celkem | 106 | 30 | 137 pro 136 profilů |

## Rozdíly v datech

- 128 profilů mělo přímou vazbu na identifikátor v půdorysu a stejné patro. Prodejní plochy jsou v `units.js` ručně rozměřené. Číslo obvykle odpovídá profilu, strana označuje vstup z pasáže nebo čelo pultu. Vzdálenosti, hloubky, dělicí stěny a přesné osy dveří jsou odhady.
- [Tchibo](https://www.palacpardubice.cz/obchody-gastro/tchibo/) odkazuje na 48, mapa značí 614. [DHL Locker](https://www.palacpardubice.cz/sluzby-zabava/dhl-locker/) je podle popisku 386. Skříňky a Levandulomat mají popisky 390 a 392. [Infostánek](https://www.palacpardubice.cz/sluzby-zabava/infostanek-palac-pardubice/) je podle popisu naproti hlavnímu vstupu. Přesná poloha Kartičkomatu v garážích je odhad.
- [Bankomaty](https://www.palacpardubice.cz/sluzby-zabava/bankomaty-v-palaci/) mají pět míst včetně venkovního. Značka v adresáři hry je u České spořitelny. [Hřiště](https://www.palacpardubice.cz/sluzby-zabava/detske-hriste/) leží v parku u severního křídla. Oba profily mají prázdné číslo patra.
- U jednotek 45, 161, 162, 165 a 200 mají přednost současné profily MEDICINE, Ploom, Yo! Yogurteria, Bar Fumé a LUGGI MEN′S před rozpornými popisky ORSAY, Pardubický perník, GRIG, Ploom a Rieker. ALPINE PRO má vazbu na zázemí 197, proto je průčelí v sousední označené ploše 198. Samotné popisky jako TRDLOKAFE, K101, LUGGI a druhý venkovní AlzaBox nepovažuji za potvrzené další provozovny.
- [Otevření přestavěného Prioru](https://www.palacpardubice.cz/o-centru/tiskove-centrum/nova-cast-palace-pardubice-se-otevre-prvnim-zakaznikum/) a mapa dokládají dvě podlaží New Yorkeru (56 a 185). [Tesco](https://www.palacpardubice.cz/obchody-gastro/tesco/) je dole, DATART a SPARKYS nahoře. [Element Gyms](https://www.palacpardubice.cz/sluzby-zabava/element-gyms/) má vlastní vstup u rohu Palackého a K Polabinám. [Cinema City](https://www.palacpardubice.cz/sluzby-zabava/cinema-city/) je nad gastro patrem.

## Revize pater 21. 12. 2026

[Půdorysy, osy eskalátorů a podklady](palac-floors.md) popisují novou kontrolu veřejné mapy a odchylky vůči ní. Čísla profilů v tabulce výše zachycují původní kontrolu adresáře. Nové zaměření se týká dispozice, čel provozoven a přechodů mezi patry.

## Lávka přes Palackého třídu

Z prvního patra vede mezi UNCS a Knihami Dobrovský otevřený vstup na lávku. Z ulice se na ni dá dostat po schodech u Paláce, po rampě u skleněné kostky nebo po schodech na západním konci protějšího ochozu. Tvar podpěr, zábradlí a červená část fasády vycházejí z [fotografie z března 2026](https://commons.wikimedia.org/wiki/File:Pardubice,_l%C3%A1vka_na_Palack%C3%A9ho_t%C5%99%C3%ADd%C4%9B.jpg). Pro rampu a ochoz sloužil také [pohled na protější stranu](https://commons.wikimedia.org/wiki/File:Pardubice,_Palack%C3%A9ho_t%C5%99%C3%ADda,_l%C3%A1vka_k_obchodn%C3%ADmu_centru.jpg). Rozměry a sklon jsou odhady přizpůsobené výšce herního terénu a patra Paláce.

V dlaždici `0_-1` končí některé cesty uprostřed jiných úseků. `js/palac/bridge-site.js` rozpoznává pět vyvýšených cest a dva obrysy budov, které nahrazuje společný model. Přízemní cesty zůstávají průchozí. `bridge-plan.js` určuje polohu a výšku povrchu pro vykreslení i chůzi. `tests/palac-bridge.test.mjs` ověřuje obě verze mapových dat, průchod do pasáže a zpět, zábradlí i průjezd pod lávkou.

## Rozsah modelu

Pro vzhled jsem použil jako reference [fotografie pasáže](https://www.herz.cz/reference/palac-pardubice), [fotografie Prioru](https://www.turistika.cz/mista/pardubice-budova-byvaleho-prioru-a-byvale-masarykove-namestie/detail) a [reportáž o přestavbě](https://pardubice.rozhlas.cz/kompletni-oprava-byvaleho-prioru-v-pardubicich-je-u-konce-misto-jednoho-roku-8814169). Hra vytváří vlastní geometrii a sazbu nápisů. Plášť, podlažní výšky, vybavení a vedlejší dveře jsou aproximace. Do garáží vedou tři výtahy, kino má jeden ukázkový sál. Obchodní nabídky využívají stávající herní systém. U ručně modelovaného objektu se neuplatní generická demolice budovy.

Regresní testy jsou v `tests/palac.test.mjs` a `tests/palac-floors.test.mjs`. Výchozí místo pro kontrolu z ulice je `?devmode&tp=990,-517,68`. U výtahu a infostánku se používá klávesa E.
