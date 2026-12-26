# WebGPU v otevřeném světě

Výchozím režimem je WebGPU. Platí i pro úvodní film v Pardubicích a předání řízení hráči. Od 26. 12. 2026 se herní zkoušky a měření provádějí pouze na ověřeném WebGPU. Starší srovnání a zmínky o F8 níže zachycují dřívější verze.

WebGPU vyžaduje podporovaný prohlížeč a bezpečný kontext (HTTPS nebo localhost). Při startu se v této verzi vytváří i pomocné plátno Three.js s WebGL. Pro určení aktivního režimu je důležité, které plátno zobrazuje herní svět.

## Jak měřit

1. Zapni **Zobrazit FPS, GPU a rozlišení**. Nastav pevné rozlišení, například **100 %**, a stejnou kvalitu grafiky. Automatická změna rozlišení může skrýt rozdíl ve výkonu.
2. Zastav se na jednom místě, počkej na načtení okolí a nehýbej kamerou. V levém horním rohu zkontroluj aktivní WebGPU a počet pixelů. Při automatické kontrole ověř po vykreslení světa `__atc.graphicsApi` a připojené plátno `#atc-webgpu`. Uložená volba sama nepotvrzuje úspěšné vykreslení.
3. Počkej aspoň několik sekund. Hra při přepnutí zahodí předchozí měření. Údaj 1% low se objeví po 100 vzorcích. Porovnej FPS, čas snímku v ms a propady při pohybu, ideálně při opakovaném průjezdu stejnou trasou.

## Denní světlo

WebGPU vykresluje otevřený svět ze scény Three.js vlastními shadery WGSL. V denním exteriéru zohledňuje výpočet rozptýleného světla sklon plochy a její natočení vůči slunci. Pracuje se světlem z okolí i s levnějším odhadem z oblohy a země. Světla lamp se přičtou samostatně.

Scéna zůstává v lineárním HDR až po závěrečnou kompozici. `outdoor-daylight.js` řídí osvětlení i tonální křivku stejnou vahou. V noci, za silného deště a při adaptaci oka na tmavý interiér ustoupí denní odezva původní křivce. Převod do sRGB probíhá jednou na výstupu.

Pro porovnání světla zachovej stejnou kameru, polohu postav a aut, denní dobu, roční období, počasí i nastavení. Běžný start s přirozeným časem ověř zvlášť. Pokud se WebGPU nespustí, uveď omezení a měření vynech.

## Odrazy, déšť a noční světla

WebGPU hledá odrazy v barevném obrazu a hloubce právě vykreslené scény. Záporná hodnota v alfa kanálu pomocného HDR obrazu označuje mokrou dlažbu, asfalt, hladinu nebo odraz na blízkém autě. Pro auta nese také směr odraženého paprsku. Mimo tyto plochy se hledání přeskočí. U okrajů záběru a za překážkami se odraz může vytratit. Řeka používá vlastní údaje o proudu a břehu. Její atribut `surf` má jiný význam než u vozovek.

U českých rybníků v Ultra se orobince stíní podle výšky a hustoty okolních trsů a směru slunce. Okřehek a pobřežní porost vymezují zelenohnědé mělčiny. Břeh se svažuje pod hladinu a chůze i návrat z vody používají stejný povrch jako vykreslení.

Pod vzdálenými stromy ve WebGPU přechází stín blízkých korun do hrubší mapy odvozené z poloh, poloměrů a výšek stromů. Dokud chybí letecký snímek, terén používá odstíny trávy a půdy podle ročního období. Na zasněžené zemi zůstává sníh. Hladina u mokřadů v Ultra využívá tutéž mapu pro přibližný odraz lesa mimo záběr a přebírá směr i pohyb oblohy ze scény.

Mapa pokrývá sedm krát sedm okolních dílů krajiny. Jeden bod představuje čtyři metry, takže mapa zachytí siluetu skupiny stromů. Podrobnosti ve výhledu dodávají odrazy z obrazu. Při pohybu kamery se za snímek doplní až tři nové díly. Mapa sdílí pole textur s normálami povrchů a leží v předposlední vrstvě před zimními parcelami.

WebGPU a WebGL sdílejí lokální mapu porostu o rozměru 120 × 120 m. Červený kanál určuje zbarvení vody, zbývající tři kanály popisují hustotu listů v různých výškách. WebGPU využívá volnou texturu pro vlastní záření materiálu. Při kontrole u Lázní Bohdaneč (x = −6174, z = −7250) porovnej stín u kořenů s vršky stébel, postupný přechod do volné vody a chůzi ze svahu do vody i zpět. Po přepnutí z Ultra na High se místní úprava břehu i hladiny vypne.

Světla vycházejí ze stejných lamp a směru světlometů jako ve WebGL. WebGPU si pro každou oblast 14 × 14 metrů označí, která z 24 nejbližších světel ji mohou zasáhnout. Odlesk na mokrém asfaltu se tím zachová i po opuštění lampy ze záběru, pokud ještě patří mezi vybraná světla. Svítící části značek a reklam určuje textura.

Stěrače sledují fázi původního mechanismu na skutečném modelu čelního skla. V zrcátkách WebGPU odhaduje pohled dozadu z okolních budov, světel a až čtyř blízkých aut. Ani při vysokém nastavení v nich nejsou všechny objekty zadní kamery WebGL.

## Správa dat

Větší skupiny objektů se stejnou geometrií zůstávají v paměti GPU. Pohyb kamery se do nich promítne společným posunem. Při přesunu o více než kilometr se počátek posune, aby zůstala zachována přesnost i daleko od středu mapy. Při úpravě matice, barvy nebo atributu jednotlivé instance nastav příslušné `needsUpdate`, stejně jako ve Three.js. Skupiny s často měněnými maticemi se přenášejí společně s pohyblivými objekty. Uvolnění objektu a vybírání starých položek z mezipaměti uvolní i jeho kopii na GPU.

U vzdálených stromů zůstane skupina na GPU, dokud pohyb kamery nebo změna dosahu detailů nemůže přesunout strom do jiné úrovně detailu. Když před začátkem snímku čekají na dokončení dva předchozí snímky, hra naplánuje další až po dokončení nejstaršího. Tím omezuje zpoždění při plné frontě na GPU.

## První místní měření 25. 12. 2026 před úpravou deště a odrazů

Apple M1 Pro, Chrome bez okna, střední kvalita, rozlišení 100 %, volná hra v poledne. WebGPU dosáhlo v těchto třech případech o 5,3–6,2 % vyšší průměrné snímkové frekvence než WebGL.

| Scéna | Rozlišení | WebGL | WebGPU |
|---|---|---|---|
| Pardubice, před nádražím | 1080 × 660 | 56,3 FPS | 59,7 FPS |
| Praha, Staroměstské náměstí | 1920 × 1080 | 56,3 FPS | 59,9 FPS |
| Praha, otočka kamery o 360° | 1920 × 1080 | 52,2 FPS | 55,0 FPS |

Každý režim dostal dva průchody po 200 snímcích v klidu a dvě otočky po 240 snímcích. Mezi měřeními se režimy střídaly. Průměr vychází z počtu snímků děleného uplynulým časem po ustálení. Při otáčení vyšel 99. percentil délky snímku v obou režimech kolem 33 ms. Výsledky ovlivňuje zátěž počítače a přibližně 60Hz limit. Zkouška nezahrnovala Windows ani celý herní svět.

## Déšť v Pardubicích, kontrola 25. 12. 2026

Ve čtyřech měřených pohledech za deště na Apple M1 Pro mělo WebGPU o 18,3–49,6 % vyšší průměrné FPS než WebGL.

| Pohled | FPS WebGL | FPS WebGPU | Rozdíl | p99 WebGL | p99 WebGPU |
|---|---:|---:|---:|---:|---:|
| Třída Míru z kabiny | 60,5 | 90,5 | +49,6 % | 34,0 ms | 29,2 ms |
| Třída Míru za autem | 62,2 | 87,1 | +39,9 % | 32,3 ms | 25,7 ms |
| Brozanská za autem | 84,8 | 108,8 | +28,3 % | 28,1 ms | 26,7 ms |
| Labe ze břehu | 82,8 | 97,9 | +18,3 % | 17,7 ms | 16,7 ms |

Chrome bez okna, vypnutý limit FPS, střední kvalita, 1920 × 1080 při 100 %. Po načtení scény se režimy střídaly. Každý běžel dvakrát po 300 herních snímcích. Průměrné FPS jsem vypočítal jako počet snímků dělený dobou měření v sekundách. Hodnota p99 je 99. percentil délky snímku ze všech 600 intervalů. Nižší hodnota značí méně výrazné propady. Kvůli rozdílnému limitu FPS nelze čísla přímo srovnávat s prvním měřením výše.

Na třídě Míru a na Brozanské stála Octavia s nastartovaným motorem ve 00:14. Na Labi byla kamera v poledne u nábřeží Václava Havla. Při srovnání v každém místě zůstala kamera stejná, okolní provoz a déšť se měnily. Krátká jízda z kabiny ve WebGPU sloužila k vizuální kontrole, do tabulky nevstupuje. Měření nepokrývá Windows ani další počítače.

## Kabina, Labe a les po připomínkách k obrazu 25. 12. 2026

WebGPU používá pro noční kabinu stejné dvě viditelné lampy a rozměry oken jako WebGL. Střecha, sloupky a hrany oken vymezují osvětlené části rukou, volantu a palubní desky. Mezi lampami zůstává slabé světlo přístrojů. Čelní sklo má zatmavený okraj, odraz palubky a až tři vrstvy kapek. Po setření zůstávají na skle jemné stopy po stěračích.

Na Brozanské je lépe vidět povrch asfaltu pod vodou. Odrazy zadních světel jsou tlumenější. Na Labi se směr hledání odrazu protějšího břehu mění podle sklonu hladiny. Objekty mimo záběr se stále nemohou v tomto odrazu objevit.

Pro les používá WebGPU údaje o výšce a poloze stromů z téže oblasti 384 × 384 m jako WebGL. Při změně dat v jednom průchodu znovu spočítá propustnost korun a výšku porostu. Stín proto slábne směrem ke špičkám stromů. Tráva má vlastní jednodušší shader, obě strany listů přijímají stejné světlo. Podklad využívá herní masku lesa, texturu listí a šířku cesty pro štěrk, krajnice a stopy kol. U kamery zůstávají některé větve hranaté, zejména na levé straně záběru z Pardubiček.

### Místní měření po úpravách

| Pohled | WebGL FPS | WebGPU FPS | Rozdíl | WebGL p99 | WebGPU p99 |
|---|---:|---:|---:|---:|---:|
| Třída Míru z kabiny | 56,4 | 75,1 | +33,1 % | 34,9 ms | 33,3 ms |
| Třída Míru za autem | 55,4 | 72,7 | +31,2 % | 34,5 ms | 33,4 ms |
| Brozanská za autem | 83,4 | 104,8 | +25,7 % | 30,2 ms | 12,2 ms |
| Labe ze břehu | 43,9 | 59,1 | +34,6 % | 46,7 ms | 35,0 ms |
| Pardubičky ve svahu | 43,3 | 59,0 | +36,1 % | 52,2 ms | 39,8 ms |
| Mikulovice v lese | 46,5 | 66,1 | +42,2 % | 52,6 ms | 43,7 ms |

Apple M1 Pro, Chrome bez okna, vypnutý limit FPS, střední kvalita, 1920 × 1080 při 100 %. Pro každý pohled a režim se počítají dva průchody po 300 herních snímcích. Průměr vychází z celkového času za 600 snímků. U 99. percentilu délky snímku je lepší nižší hodnota.

Octavia stála za deště ve 00:14 na třídě Míru (1258, −571) a na Brozanské (1593, −3760). Labe (918, −1044) jsem porovnal za deště v poledne. V Pardubičkách (2372, 856) a u Mikulovic (2314, 4139) bylo v poledne jasno. Souřadnice jsou v herních metrech X a Z. Srovnání zahrnuje jen průchody se shodnou polohou a orientací kamery. Provoz a fáze deště se mění. Krátká jízda na třídě Míru sloužila k vizuální kontrole mimo měření FPS.

Na třídě Míru za autem trval jeden snímek WebGPU 182 ms. U Labe při prvním měření vyšlo 48,2 FPS ve WebGL a 61,0 FPS ve WebGPU, kde se objevil i snímek dlouhý 319 ms. V tabulce je samostatné opakování se stejnou kamerou. Při něm už tento výkyv nenastal. Změny zatížení počítače mohou ovlivnit absolutní hodnoty mezi měřeními.

Ve všech šesti pohledech mělo WebGPU na tomto Macu o 25,7–42,2 % vyšší průměrné FPS než WebGL. Prošlo všech 215 automatických testů. Výchozím režimem zůstává WebGL. Výsledky platí pro místní verzi, Windows jsem neověřil.

## WebGPU za jízdy a blízký les, 25. 12. 2026

Při jízdě v lese trval jeden snímek 123,1 ms. Přímo v kopírování obrazových dat do WebGPU uplynulo 110 ms. V dalších průjezdech jsem zachytil opakované nahrávání stejné textury vzdálených chodců, až 44,8 ms za snímek. Na třídě Míru také příprava jediné mapy trávy pro blok 120 × 120 m zabrala 42 ms. U dřívějších výkyvů ve stoje nebyly tyto údaje zaznamenané, jejich příčina zůstává neznámá.

WebGPU teď sdílí obrázek chodců a zachovává výřez pro každou postavu. Velké letecké fotografie nahrává po pruzích, zatímco zůstává vidět předchozí podklad. Oba režimy na počítači používají předem dekódované detailní textury postav, pokud prohlížeč podporuje ImageBitmap. Společný výpočet trávy se může pozastavit i uprostřed bloku a zveřejní jen hotovou mapu. Při výpočtu travnatých a zpevněných ploch se každá hrana polygonu zpracuje pouze pro řádky, které skutečně protíná.

WebGPU vykresluje smrky z větví se samostatnými postranními výhony, kůru s mechem, trsy kapradin, keře a skupiny chorošů. Nové detaily se řídí polohou kmenů a lesní maskou, jsou dekorativní a nemění kolize. Za sucha a světla se mezi stromy pohybuje drobný hmyz. Objemové světlo využívá deset vzorků mezi kamerou a viditelným povrchem v polovičním rozlišení. Vyžaduje zapnuté paprsky a stíny. Za deště zůstává listí a hlína matnější, v kolejích se drží lesklejší mokré plochy.

| Úsek | Průměr FPS před → po | P99 před → po | Nejdelší snímek před → po | Snímky ≥ 50 ms před → po |
| --- | ---: | ---: | ---: | ---: |
| Třída Míru, kabina v noci | 69,2 → 73,7 | 43,8 → 29,8 ms | 66,7 → 36,5 ms | 5 → 0 |
| Mikulovice, za autem v poledne | 104,9 → 91,5 | 17,8 → 18,0 ms | 123,1 → 36,3 ms | 3 → 0 |

Na každém místě proběhly dvě krátké jízdy za deště před úpravou a dvě po ní. Po úpravě se v žádné ze čtyř měřených jízd neobjevil snímek dlouhý alespoň 50 ms. V lese klesl průměr FPS a mírně se zhoršil P99. Jde o místní měření WebGPU na Macu, Windows ani dlouhodobý provoz tím ověřené nejsou.

Octavia ve volné hře, Apple M1 Pro, Chrome bez okna, vypnutý limit FPS, střední kvalita, 1920 × 1080 při 100 %. Na třídě Míru je start v (1258, −571) s natočením −1,184 rad ve 00:14, v lese v (2326,35, 4116) s natočením 2,632 rad ve 12:00. Po načtení okolí zrychlování 3,55 s, dojezd 0,66 s a brzdění 1 s. Délka průjezdu 58–60 m ve městě a 53–56 m v lese. Pro každý řádek a verzi jsou spojené intervaly snímků z obou průjezdů. Celkový počet snímků dělený dobou jízdy dává průměr FPS. Počítám rozdíly časových značek snímků prohlížeče, bez pořizování snímků obrazovky. Přesun mezi místy a načtení okolí zůstávají mimo měření. Při přesunu do centra se i po úpravě objevil snímek 299,8 ms.

Při dalším průjezdu třídou Míru za deště (175,7 m za 15,7 s) byl průměr 71,5 FPS a nejdelší snímek trval 38,8 ms. Pomalejší jízda u Mikulovic (54,3 m za 10,8 s) vyšla na 92,7 FPS a nejdelší snímek trval 18,7 ms. Tyto dvě jízdy jsou mimo tabulku.

Přepínání F8 mezi WebGPU a WebGL jsem ověřil v Pardubičkách i u Mikulovic. Prošlo 297 automatických testů a po poslední změně mokrého povrchu také opakování 78 z nich. Úpravy jsou místní, bez nasazení.

## Zima, lidé v autech a noční jízda, 25. 12. 2026

Na Brozanské se při změně roční doby mění sníh v kolejích i na okrajích silnice. V Mikulovicích se vzdálené listnáče vykreslují bez listí a jehličnany se sněhem. Okolní letecký snímek dostává souvislou sněhovou vrstvu bez ohledu na letní barvu. Na třídě Míru se tání a odrazy kaluží řídí odkrytou částí dlažby. Při dešti se v zimě používá sněhová pokrývka 0,48 a mokrost 1 podle `climate.js`.

Pevnou siluetu města jsem z odrazů aut odstranil. Blízký lak a sklo hledají průsečík odraženého paprsku s hloubkou aktuálního obrazu. Za hranicí obrazu se vzhled odhaduje z výšek skutečných budov, korun stromů, země a oblohy. Skryté detaily se mohou ztratit. Vlastní světla vozidla už neztmavuje stín koruny stromu. Polohu zadních světel určuje geometrie svítilen. Záře na zemi sílí při brzdění. Oba režimy za tmy ztmavují mraky před hvězdami.

WebGPU přebírá sedící řidiče a spolujezdce ze stejné sady šestnácti pohledů na postavu jako WebGL. Změněný řádek se přenese na pozadí. Při čekání nebo bez dostupného modelu se zobrazí zjednodušená zaoblená postava. Ověřený byl řidič Octavie, nikoli každá zvláštní póza nebo obsazení sedadel.

Póza hráče se připraví před odečtením částí těla, výstroje a stínů. Úplné zamrznutí animace se v místním testu nepodařilo zopakovat ani před změnou. Po vystoupení, přepnutí F8 a opětovné chůzi jsem ověřil různé fáze kroku a návrat do klidu.

| Krátká jízda WebGPU | Průměr FPS | P99 | Nejdelší snímek |
| --- | ---: | ---: | ---: |
| Třída Míru, zimní déšť v noci | 73 | 35,6 ms | 44,7 ms |
| Mikulovice, jasná letní noc | 107 | 17,8 ms | 17,9 ms |
| Mikulovice, polední sněžení | 107 | 17,8 ms | 17,8 ms |

Jedna jízda na scénu po načtení okolí, Octavia zvenku v Chromu bez okna, Apple M1 Pro, 1920 × 1080, střední kvalita, bez limitu FPS. Měření zahrnuje zrychlení 2,55–3,1 s, dojezd 0,42 s a brzdění 0,34 s, bez fotografování. Na jednotlivých místech bylo zaznamenáno 285, 396 a 356 intervalů snímků prohlížeče. Mezi místy se auto přesunulo přímo. Po měření ještě přibyly vrstvy zasněžených větví na vzdálených jehličnanech. Nejde o dlouhodobý test ani přímé porovnání výkonu s WebGL.

Prošlo 348 automatických testů a po doladění vzdálených stromů 56 opakovaných testů. Změny jsou místní, bez nasazení a bez ověření na Windows.

Při poslední vizuální kontrole už běželo FL Studio. Prohlížeč měl sníženou prioritu, takže okamžitá FPS z těchto snímků nejsou součástí měření v tabulce.

## Denní světlo, sníh a noční obzor, 26. 12. 2026

V Mikulovicích původní WebGPU vynechávalo vzdálené lampy i bodovou vrstvu sídel. Při místním testu na poli obsahoval plán 39 blízkých lamp, 599 vzdálených bodů a 20 454 bodů v širším okolí. Jde o počty před testem viditelnosti. V největší vzdálenosti hra odhaduje rozmístění světel podle zastavěných ploch. WebGPU nově používá tytéž zdroje, rozsahy a mlhu jako WebGL. Pevné přisvětlení trávy za tmy mizí. Obloha, měsíc a lokální světla zůstávají oddělené.

Vrstvu sněhu nyní zásobuje stejná mapa jako ve WebGL a při výpočtu kontaktu pneumatik. Poslední vrstva pole textur povrchů nese výšku, zrno a sklon sněhu. Starší koleje na lesní cestě mají šířku, nepravidelný okraj a stlačení podle forest-track-weather.js. Otisk kol právě projetého auta je samostatná geometrie se vzorkem pneumatik.

V obou režimech se změnil poměr přímého slunce a světla oblohy. Krátké směrové stíny při zapnutých stínech a AO vycházejí z hloubky obrazu. Okraje mimo záběr se v tomto výpočtu neuplatní. Okolní střechy omezují výhled na oblohu podle místní mapy výšek. Jde o aproximaci nepřímého světla. WebGPU navíc tlumí denní světlo na sedadlech podle střechy a oken, vykresluje krytinu ze sdíleného atlasu a změkčuje odlesky na suchém laku.

Prošlo 215 automatických testů ve 27 souborech. Místní kontrola v Chromu na Macu zahrnula nádraží v poledne a odpoledne, Brozanskou za sucha a při sněžení, noční déšť na třídě Míru a obzor, mraky i průjezd zasněženým lesem u Mikulovic. Změny nejsou nasazené. Výkon ani Windows tato kontrola neověřuje.

Při přesunu na třídu Míru se v StationPassages.cut kopíroval přes JSON i živý shader povrchu s texturami. V surfaces.js je nyní mimo výčet kopírovaných vlastností. Při opakované kontrole se obě kopie vytvořily bez shaderu, bez varování o serializaci textur a přepnutí F8 fungovalo. Část kontroly proběhla za běhu FL Studia se sníženou prioritou testovacího prohlížeče.

## Vícenásobné odrazy denního světla ve WebGPU, 26. 12. 2026

V Nastavení → Grafika → Světlo a efekty je pro WebGPU volba Globální osvětlení (WebGPU). Při zapnutých vržených stínech je výchozí stav zapnuto. Vlastní volba se ukládá nezávisle na předvolbě kvality. V noci se výpočet zastaví. Přepnutí F8 na WebGL nemění jeho osvětlení.

Mřížka ve světových souřadnicích pokrývá 96 × 48 × 96 metrů. Tři kolmé projekce zapisují do metrových voxelů barvu, orientaci povrchu a množství přímého světla po testu proti stínové mapě. Zapojují se i neprůhledné objekty za kamerou. Z každé ze 16 384 sond vychází 48 paprsků. Zásah vrací přímé a dříve vypočtené nepřímé světlo odražené od materiálu. Opakování přenáší světlo mezi povrchy. Sonda ukládá šest směrů osvětlení. Barva se interpoluje v prostoru a podle normály přijímajícího povrchu.

Po inicializaci se obvykle přepočítá čtvrtina sond na snímek. Mřížka se posouvá po celých roztečích sond. Při větším skoku kamery nebo náhlé změně slunce či sněhu se minulý výsledek zahodí. Na hranicích se přechází do původního osvětlení. Dosah a rozlišení jsou omezené. Tenké stěny mohou propouštět světlo, rychlý pohyb může předběhnout aktualizaci. Drobné předměty, průhledné plochy a animovaná těla nejsou samostatnými zdroji odrazů. Zrcadlové odlesky, stíny jemných detailů a noční lampy mají dál vlastní výpočet.

Při oddělené kontrole na GPU svítilo přímé světlo jen na první ze dvou protilehlých stěn. Na straně druhé, bílé stěny se při prvním průchodu naměřila nula, po dalších průchodech červené světlo. Po změně červené stěny na modrou a resetu se totéž zopakovalo v modré. Prošlo 90 automatických testů včetně pohybu mřížky, přepínače, nočního vypnutí a stěny mimo zorné pole.

Místní měření proběhlo před hlavním nádražím v Pardubicích, zvenku před zaparkovanou Octavií v poledne za jasného letního dne. Kamera byla na pozici (33,21, 223,50, −121,30), natočení 8,118 rad a sklon 0,12 rad. Chrome bez okna, Apple M1 Pro, 1920 × 1080 při 100 %, střední kvalita, bez limitu FPS. Každý režim se měřil třikrát po zhruba 8,5 sekundy. Střídaly se pokusy s GI a bez něj, pak tři s WebGL. Počítaly se intervaly herních snímků při aktivním zobrazení světa. Přepnutí F8, focení a počáteční načítání se neměřily. Průměr je počet intervalů dělený dobou měření, P95 je 95. percentil délky intervalu.

| Režim | Jednotlivé průměry FPS | Intervaly | Doba | Průměr FPS | P95 |
| --- | --- | ---: | ---: | ---: | ---: |
| WebGL | 4,67 / 6,29 / 5,49 | 139 | 25,38 s | 5,48 | 296 ms |
| WebGPU bez GI | 6,71 / 9,88 / 7,49 | 202 | 25,13 s | 8,04 | 273 ms |
| WebGPU s GI | 9,38 / 9,66 / 6,60 | 218 | 25,51 s | 8,55 | 266 ms |

Běželo FL Studio a testovací Chrome měl sníženou prioritu. Rozdíl 0,51 FPS mezi průměry WebGPU je uvnitř rozptylu jednotlivých pokusů. Z těchto hodnot nelze vyvodit zrychlení po zapnutí GI ani předpovědět výkon při běžné prioritě.

V druhém měření přímo na GPU se zapsalo 112 snímků ve čtyřech střídavých blocích po 28. Z 56 snímků se zapnutým GI proběhl ve 33 jen výpočet světla s mediánem 1,18 ms. V dalších 23 se obnovovala i geometrie a medián součtu obou průchodů byl 3,60 ms. V průměru tyto průchody trvaly 2,39 ms na snímek se zapnutým GI. Nezahrnují kopii pole ani čtení sond při vykreslování materiálů. Hlavní průchod světa měl v tomto měření průměrně 14,36 ms bez GI a 14,74 ms s GI. Tyto časy nezahrnují celý snímek a nelze je přímo převést na FPS hry.

## Materiály budov a vegetace za dne, 26. 12. 2026

Na ručně modelovaných budovách používá WebGPU značku materiálu z `landmarkskit.js`. Na obkladu pardubického nádraží se střídají tři odstíny keramiky ve formátu 30 × 15 cm. Výpočet spár a zkosení hran vychází z velikosti pixelu promítnutého na povrch. U vzdálených stěn se detaily postupně ztrácejí. Omítka má jemnou strukturu a stopy po dešti, kov a keramika se liší drsností a odrazivostí.

Odraz v oknech vychází z úhlu pohledu, oblohy a zjednodušených výškových map okolních budov a korun. Výpočet v blízkosti fasád sahá do vzdálenosti 86 m od kamery. Rámy vycházejí z členění oken modelu, dojem hloubky za sklem vytváří posun vzoru vůči rámům podle úhlu pohledu. Vzor neodpovídá skutečnému interiéru. Odraz nezahrnuje pohyb chodců a dopravy. Noční svícení oken dál používá původní masku.

Vzdálené olistěné stromy používají atlas druhů a variant z `treeimpostor.js`. Přenos do WebGPU čeká na dokončení čtení z WebGL pomocí `clientWaitSync` s nulovým časovým limitem. Po změně zdroje se zahodí i nedokončené čtení a obnoví rozměry korun v uložených instancích. Zjednodušený prostorový model zůstává pro stíny, globální osvětlení, zimní siluety a dobu před převzetím atlasu. Zblízka využívají větve vlastní normály jednotlivých částí koruny a listy zachovávají i světlé špičky nad hodnotou 1. Průsvit závisí na směru slunce, zastínění a odhadované délce dráhy světla v koruně.

Místní úpravy fasád a vegetace ve WebGPU prošly 186 testy a vizuálním srovnáním s WebGL v osmi záběrech před hlavním nádražím v Pardubicích. FPS se tentokrát neměřily.

Srovnání `WebGPU-materialy-a-zelen.html` obsahuje 19 herních snímků v rozlišení 1920 × 1080 ze střední kvality v Chromu na Macu. Sedm dvojic je z poledne, jedna z odpoledne. U tří pohledů od Octavie lze zvolit také starší WebGPU se stejným nastavením GI. Pozice, směry, čas a přiblížení kamer byly porovnány z protokolů. Při přepínání se dál pohybují lidé, doprava a obloha. U vzdáleného stromořadí zůstává WebGPU tmavší než WebGL. Kontrola proběhla lokálně bez nasazení.

## Živé odrazy oken a stromy v dálce, 26. 12. 2026

WebGPU vybere z viditelných oken v předchozím snímku nejvýraznější svislé plochy do 62 m. Seskupuje okna na stejné rovině. Přednost mají velké plochy a mírně také ty z předchozího snímku, aby se výběr při pohybu kamery zbytečně neměnil. Střední nastavení dovoluje jednu rovinu, vysoké a ultra dvě. Nízké nastavení a ostatní okna dál používají odhad z oblohy a výškových map.

Pro každou vybranou rovinu se v každém snímku vykreslí zrcadlené okolí ve výřezu 768 × 384. Používají se aktuální světové transformace, animované kostry, masky listí a světla vozidel. Sklo přijímá zjednodušený obraz neprůhledné geometrie, bez dalšího zrcadlení a bez průhledných efektů. Odraz využívá sdílenou hloubku a barevný cíl, data zůstávají na GPU. Přechod do odhadu probíhá od 43 do 62 m. Přesná geometrie se proto neodráží ve všech oknech současně.

Zrcadlený pohled vstupuje také do výběru dílů aut v `js/carinstances.js`. Jinak mohlo v okně u auta za kamerou chybět kolo. U zapuštěných oken na tenké oboustranné stěně odraz vynechává obě vrstvy fasády do 39 cm od roviny. Při zkoušce u haly se v okně míjely jedoucí Octavia a dvojice chodců, za nimi projížděl autobus.

Koruny v dálce mají upravené stínování podle propustnosti a hustoty listů, jemnější příměs protisvětla a odlišnou odezvu jehličí. Normály po filtraci okrajů zůstávají v jednotkovém kruhu. Za jasného dne je slabší vzdušný opar společný pro stromy i budovy. Výpočet počasí a hranice vykreslování zůstávají zachované.

Místní kontrola živých odrazů a stromů zahrnovala 217 testů, sedm dvojic záběrů WebGL a WebGPU před pardubickým nádražím a deset snímků ze dvou průjezdů ve WebGPU.

Poledne, léto, jasno, střední kvalita, pevné rozlišení 1920 × 1080. Chrome bez okna se zapnutou akcelerací Metal na Apple M1 Pro bez FL Studia. Srovnání `WebGPU-zive-odrazy.html` obsahuje i tři kontrolní snímky WebGPU s vypnutou živou složkou odrazů. V obou variantách WebGPU zůstalo zapnuté globální osvětlení. Model nádraží ve srovnání předchází samostatným úpravám exteriéru podle fotek z roku 2026.

První sekvence jízdy vznikla před posledním doladěním oparu a korun. Druhá, všech sedm dvojic a měření jsou z výsledné verze.

Před vstupem do haly na M1 Pro dosáhlo WebGL 68,4 FPS, WebGPU se živým odrazem 67,1 FPS a WebGPU bez něj 72,4 FPS. Výsledky platí pro tento záběr z pevné kamery.

Po zahřátí hry proběhla pro každou variantu tři měření po osmi sekundách s viditelným herním rozhraním. Zaznamenávaly se intervaly mezi snímky celé hry. Jejich 95. percentil dosáhl ve stejném pořadí 19,9 ms, 17,3 ms a 16,4 ms. Při kontrole před každým měřením i po něm byla aktivní jen tato herní úloha. Provoz ve hře se měnil. První sérii zatíženou souběžnými úlohami výsledky nezahrnují.

## Živé odrazy při jízdě před nádražím, 26. 12. 2026

Pevné části ulic a fasád se pro hlavní kameru a každou odraznou plochu vybírají zvlášť. Bloky po 96 trojúhelnících zachovávají pořadí kreslení, stejné vrcholy a indexy. Sousední úseky se slučují. Změna geometrie, transformace nebo tabulky instancí obnoví příslušné meze. Stíny a nepřímé světlo dál pracují s celými vybranými objekty. Neprůhledné povrchy používají specializace téhož shaderu, do jejich přípravy zůstává aktivní obecná varianta.

Při kontrole pěti poloh u nádraží klesl počet trojúhelníků v živém odrazu o 41,2 až 49,7 % a ve všech pěti párech se shodoval každý pixel odrazu 768 × 384.

Kontrola proběhla dvojím vykreslením téže scény s výběrem bloků a bez něj. Při kontrole celého obrazu 1920 × 1080 se přepínala i specializace shaderu. V každém snímku se lišilo 17 až 297 pixelů z 2 073 600. Největší rozdíl jedné barevné složky byl 120 z 255. Čtení pixelů ani ukládání obrázků neprobíhalo během měření FPS. Před společným vydáním prošlo 992 testů ze 119 souborů.

Na trase dlouhé 61 m dosáhlo WebGL 49,0 FPS, původní WebGPU 50,9 FPS a upravené WebGPU 61,9 FPS. U vchodu se stojícím vozem vyšlo ve stejném pořadí 58,8 / 52,5 / 62,5 FPS.

95. percentil délky snímku za jízdy byl 33,5 / 32,5 / 21,7 ms, ve stoje 26,5 / 23,4 / 20,8 ms. Všech 762 vzorků jízdy v upraveném WebGPU mělo aktivní živý odraz i globální osvětlení.

Na Apple M1 Pro běžel Chrome bez okna s akcelerací Metal bez omezení FPS a bez FL Studia. Test používal jednu lokální kopii hry se stejnou geometrií nádraží, střední kvalitu, rozlišení 1920 × 1080, jasné letní poledne a viditelné herní rozhraní. V obou verzích WebGPU zůstalo zapnuté globální osvětlení a živé odrazy. Pro každou variantu proběhly dvě jízdy a dvě zastavení po přibližně 5,5 s. Pro porovnání se použily jen dvě úplné série před spuštěním FL Studia. Další série ovlivnila kolize v provozu nebo spuštění FL Studia. V testovací kopii ještě chyběly souběžné opravy demolic a časování závodu. Celkové FPS vychází ze součtu intervalů mezi snímky hry. Provoz se měnil a při části měření běžela další herní úloha. Místní soubory WebGPU-jizda-nadrazi.html a WebGPU-jizda-nadrazi.csv obsahují jednotlivé výsledky a záznam intervalů.

Pro zopakování použij v Pardubicích Octavii, počátek (x, z) = (−16, −125.268), směr −π/2 − 0,024 rad. Přidej plyn do 13,5 m/s, poté nech vůz jet setrvačností. Měř od x = −13 do x = 48. Kamera sleduje vůz z bodu (−4.1, 2.85, −5.7) na cíl (2.8, 1.3, 1.2) vůči poloze auta ve světových osách. Zorný úhel je 54,2° a zoom 1,16. Při stání je kamera v (26, 224, −103.8) s cílem (27, 224, −91.4) a zoomem 1,3.
