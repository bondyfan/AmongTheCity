# Podzemní parkování v Paláci Pardubice

Lokální stav a kontrola podkladů 21. 12. 2026. Úprava se týká 1. PP, příjezdové cesty a výjezdu. Navazuje na [dispozici pater](palac-floors.md).

## Kudy ve hře

1. Ve Volné hře vyber Pardubice. Přijeď po nábřeží Závodu míru od kruhového objezdu směrem k Masarykovu náměstí. Začátek zkušební trasy je u bodu `?devmode&tp=828,-782.1,281.31`. Přímo na odbočce lze začít přes `?devmode&tp=857.5,-775.3,191.31`. Parametr umístí postavu, auto se tím nepřidává.
2. V osobním autě odboč doprava, drž pravý pruh pod modrou cedulí a zpomal před závorou. Na nájezdu se otevře automaticky. Vlevo jsou myčka a dobíjení. Vpravo hledej červené označení A a přechod k výtahu.
3. Po zaparkování vystup klávesou **E**. Před výtahem stiskni **E** a vyber přízemí. Stejně se vrať do garáží. U auta použij **E** k nastoupení, podrž **F** ke spuštění motoru a vycouvej pomocí **S**. Krátké **F** přepíná světla. **C** přepíná kameru.
4. Sleduj zelené šipky k výjezdu, projeď druhou závorou a nahoře odboč doprava. Pěšky je průchozí i okraj rampy kolem sklopené závory. Jde o popis herní trasy.

## Jaké podklady určují model

| Podklad | Co z něj vychází |
|---|---|
| [Parkování centra](https://www.palacpardubice.cz/o-centru/parkovani/) a [parkovací řád](https://www.palacpardubice.cz/download/pdf/parkovaci-rad-palac-pardubice.pdf?v=2025-02-01) | Vjezd z nábřeží, zadní rezidentní prostor, 1. PP a výškový limit 2,10 m pro běžný provoz. K Polabinám obsluhuje venkovní parkoviště. Údaj přes 600 míst je součet za tři typy parkování. |
| [Český rozhlas Pardubice s fotografiemi křižovatky](https://pardubice.rozhlas.cz/dopravni-omezeni-u-nakupniho-centra-v-pardubicich-zustanou-nastalo-9333821) a [ortofoto ČÚZK](https://ags.cuzk.cz/arcgis1/rest/services/ORTOFOTO/MapServer/export?bbox=15.7674,50.0376,15.7694,50.039&bboxSR=4326&imageSR=3857&size=840,900&format=jpg&f=image) | Dvě větve napojené na nábřeží, směr příjezdu od kruhového objezdu, červenobílé oddělení a výjezd vpravo k semaforům. |
| [Mapa centra](https://www.palacpardubice.cz/mapa-obchodu/), [veřejná geometrie](https://www.palacpardubice.cz/map-data.php?tenant=palacpardubice) a [profily](https://www.palacpardubice.cz/json-stores.php) | Podlaží 59, vjezd 254, rezidenti 399, myčka 61, nabíjení 410, boxy 384 až 386 a rozsah větších neveřejných prostor. Vlastní obrysy obchodů zůstávají v units.js. |
| [Automyčka Palác](https://www.palacpardubice.cz/sluzby-zabava/automycka-palac/), [elektromobilita](https://www.palacpardubice.cz/o-centru/elektromobilita/), [fotografie nabíjení](https://www.palacpardubice.cz/images/cms/683-6-cms.jpg) a [další úhly na PlugShare](https://www.plugshare.com/location/587820) | Poloha vlevo po sjezdu, zelená stání, modré stojany, žluté hrany a červené sloupy A. |
| [Pokladny centra](https://www.palacpardubice.cz/images/cms/131-6-cms.jpg) a [fotografie z garáží na Novinkách](https://www.novinky.cz/clanek/krimi-kvuli-pozaru-v-podzemnim-parkovisti-evakuovali-v-pardubicich-obchodni-centrum-40536444) | Barevné orientační plochy, pokladny, modrá D, stropní rozvody, svítidla a vzhled povrchu. |

Fotografie sloužily k vizuálnímu porovnání. Geometrie, povrchy a nápisy vznikají v kódu. Z videa se nepodařilo získat další ověřitelné rozměry.

## Měřítko a odhady

- Převod souřadnic mapy přes počátek a měřítko dlaždice 0_-1 a funkci `local` dává obálku přibližně u 29,8–174,6 a v −2,2–147,8 m. Vjezdový bod vychází na (132,9 / 150,4). Hra používá dvě navazující plochy, zaoblení a nepravidelný okraj u bývalého Prioru zjednodušuje. Rezidentní vjezd je oddělen sklopenou závorou, pěší mezery zachovávají cestu k západnímu výtahu.
- Na západě i severu mají přednost výtahy z `plan.js`. Jejich pozice jsou herní. [Popis bankomatů](https://www.palacpardubice.cz/sluzby-zabava/bankomaty-v-palaci/) zmiňuje i eskalátory do garáží. Nepodařilo se jednoznačně spárovat všechny podzemní značky 75, 79, 82 a 77 s patry. Do pasáže se teď jde třemi výtahy. COCO 181 zůstává o patro nad přízemím, s čelem k severu.
- Délka klesání 62 m, šířka 9,9 m, výška tunelu 3,18 m před svítidly, poloha závor, přesné členění řad, barvy B a C a uspořádání zázemí jsou modelové. Limit na portálu se kontroluje podle profilu vozidla. Značení zahrnuje 260 běžných a rezidentních stání plus čtyři dobíjecí. Jde o počet nakreslených míst ve hře. Jednotlivé parkovací manévry nebyly ověřeny na všech místech.
- Závory fungují podle polohy hráčova auta. Lístky, časový tarif, otevírací doba, pronájmy, dobíjení a pokladny nemají samostatnou simulaci. Odstavená auta tvoří pevnou geometrii s kolizemi, bez přidávání vozidel do sítě.

## Technika a ověření

- `garage-plan.js` odliší rampu otevřenou k nebi od překryvu se stavbou. Pod portálem používá dosavadní výšku kol. Dva okraje vozovky se vzorkují odděleně. Krátká plocha pod výjezdovým přechodem vyrovnává rozdíl silničních povrchů. Stejná výška platí pro kola i pro chodce. Výřez terénu používá stávající materiál podchodů pouze v obdélníku otevřené rampy.
- `garage-ramp.js` zahrnuje portál, zdi, středový ostrůvek, signalizaci, směrové závory a jejich kolize. `garage.js` a `garage-cars.js` skládají vybavení do společných sítí po materiálech. Záře světel na podlaze vzniká výpočtem v materiálu. Každé svítidlo ani každé auto nevyvolává vlastní vykreslení. Rozsah podzemí se skryje mimo garáže a příjezd.
- `node --test tests/palac*.test.mjs` zahrnuje průjezd oběma pruhy, výškový souběh, průchod okolo závor, profil dodávky, kolize a souvislou pěší cestu od stání ke všem podzemním službám a výtahům. Zahrnuje také původní test Paláce a kontroly pater a COCO.
- Kontrola v běžící hře používá místní Volnou hru a automatizované běžné vstupy. Zkušební Octavia a hráč se vloží před odbočku. Vlastní trasu řídí klávesy, pohled myší a tlačítka výtahu. Změna souřadnic po dojetí na ulici slouží pouze k vynucení uvolnění oblasti a nového načtení. Pevné kamery s úhlem 65° slouží k porovnání scén, odděleně od jízdy.
