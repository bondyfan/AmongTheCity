# Praha 2, náměstí Míru

V pracovním stromu 26. 12. 2026 přibyly bazilika sv. Ludmily, Divadlo na Vinohradech, Národní dům, radnice Prahy 2, park s pomníkem bratří Čapků a sezónní tržiště. Jde o lokální model exteriérů, bez změny ekonomiky nebo provozu tramvají.

## Podklady a hranice rekonstrukce

* [Mapa a snímky MČ Praha 2, 2024](https://encyklopedie.praha2.cz/sites/default/files/publikace/web_namesti_miru_skl.pdf) ukazují průčelí a bok kostela, radnici, Národní dům a divadlo na stranách 1, 5, 7, 8 a 10. Strany 14 a 16 zachycují drobné stavby a plán parku. Tvar štítů a střech, rytmus oken, rozeta a sochy jsou modelované odhadem podle snímků.
* [Prague City Tourism](https://prague.eu/en/objevujte/church-of-st-ludmila-kostel-sv-ludmily/) uvádí výšku obou věží 60 m. Schodiště vychází z mapového úseku k západnímu portálu. Počet a výška stupňů jsou herní odhad. Ciferníky jsou statické.
* [Divadlo na Vinohradech](https://www.divadlonavinohradech.com/aktuality/detail/1377) oznámilo v roce 2026 stěhování do Radiopaláce kvůli rekonstrukci. Budova v modelu má historický vzhled bez dočasného stavebního záboru.
* [Encyklopedie Prahy 2](https://encyklopedie.praha2.cz/park/1015-park-na-namesti-miru) dokládá výsadbu i umístění pomníku. Keře, počet laviček, květy a lampy jsou zjednodušené. Cesty a původní stromy mimo průhledy zůstávají z herní mapy.
* [Noviny Prahy 2 v březnu 2026](https://www.np2.cz/03-2026/praha-2-oslavi-jaro-modrym-pondelim) uvádějí 21. březen, břízu a 42 stánků. [Prosincové snímky z roku 2026](https://www.np2.cz/12-2026/praha-2-zari-do-noci-fotogalerie) a [termín v přehledu Avantgarde Prague](https://www.avantgarde-prague.cz/vanocni-trhy-v-praze-2026/) posloužily pro adventní variantu. Na náměstí je kvůli průchodům a výkonu jen 18 stánků. Automatika používá pražské datum od 20. listopadu do 24. prosince a od patnáctého dne před velikonoční nedělí do Velikonočního pondělí. Opakování v dalších letech a konec velikonočního trhu jsou herní odhad. Ruční jaro a zima ukazují konkrétní trh, léto a podzim ponechají plochu volnou.

## Umístění a test

Půdorysy jsou ze stávajících dat města v dlaždici `cz/-20_-2`. Přepočet souřadnic je podle počátku a měřítka herní mapy. Při dalším přegenerování dat zkontrolovat i samostatné věžové části.

| Stavba | Střed v metrech x, z | Zeměpisná šířka a délka (přibližně) |
| --- | --- | --- |
| Bazilika | -94499.81, -4867.58 | 50.075470, 14.437154 |
| Divadlo | -94503.72, -4963.49 | 50.076332, 14.437099 |
| Národní dům | -94419.41, -4884.73 | 50.075624, 14.438276 |
| Radnice u Jugoslávské | -94672.55, -4830.46 | 50.075136, 14.434743 |

Statické části používají společný materiál městských dominant a původní dělení do buněk. Názvy budov i stánků jsou součástí 3D geometrie, aby se v obou režimech vykreslování obešly bez atlasu obrázků pro obchody. Vzdálená věžová silueta se předává stejným způsobem jako ostatní pražské dominanty. Stánky a květy používají společnou síť v okolí náměstí. Detail vystaveného zboží a hustší květy se přidají jen v blízkém Ultra a jeho vlastním nastavení. Při odchodu z okolí se dynamická geometrie uvolní.

Pro kontrolu zvolit volnou hru v Praze s `?devmode&tp=-94588,-4847,105`. Západní pohled sleduje osu k portálu, jižní přístup vede od tramvaje. Samostatný test `tests/vinohrady-miru.test.mjs` ověřuje půdorysy, pohyb, sezóny, podrobnost a vzdálenost od kolejí.

## Ověření 26. 12. 2026

V lokální kontrole prošlo 26 z 26 testů v souborech `vinohrady-miru.test.mjs`, `landmarks-praha-wide.test.mjs` a `tram-prague-contact.test.mjs`. Nejmenší naměřená vzdálenost mezi vrcholy geometrie parku včetně obrysů sezónních překážek a osami kolejí byla 6,36 m. V testu mají čtyři blízké budovy dohromady 26 184 trojúhelníků, statický park 9 604 a blízký zimní trh 8 889 v Low a 17 619 v Ultra. Tyto počty samy o sobě neměří snímkovou frekvenci.

V běžící hře jsem ověřil pohled pěšího, příjezd od Jugoslávské a přepnutí letní, velikonoční a adventní scény ve WebGL Medium i WebGPU Ultra. Na schodech jsem porovnal výšku a kolize ve 38 bodech až ke dveřím. Tramvaj je zachycená před radnicí a v oblouku u parku. Neprobělo měření FPS ani jízda po celé trase. Ve WebGPU může u křižovatky příliš svítit semafor. Na přechodech mezi povrchy místy prosvítá původní cesta.

Porovnání před a po používá šest shodných pohledů ve WebGL Medium. Kontrolní verze při načítání lokálně vynechala registraci Vinohrad, ostatní změny sdíleného pracovního stromu zůstaly aktivní. Druhé porovnání má devět dvojic WebGL Medium a WebGPU Ultra. Kamera je pro stejné místo pevná, chodci, doprava a oblačnost se mohou lišit. Oba lokální soubory HTML obsahují snímky přímo. Změny této úlohy zůstaly lokální bez přidání do indexu, commitu či nasazení.
