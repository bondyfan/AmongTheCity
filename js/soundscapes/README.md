# Ruchy prostředí v Among The City

## Frankovo zadání z 24. 12. 2026

Realistické zvukové prostředí přímo ve hře. V nákupním centru a v klubu mají být trochu slyšet lidé, kteří se baví. V přírodě letní louka, les, potok a různí ptáci. Použít nejnovější model ElevenLabs SFX.

## Moje režijní volby pro místní poslech

| Kde poslouchat | Co se mění |
| --- | --- |
| Palác Pardubice, vstup z Masarykova náměstí | Přes šest vstupů proniká dovnitř ulice. V přízemí se během prvních osmi metrů uzavírá filtr. V pasáži je slyšet vzdálený hovor a občasné kroky kolemjdoucích. |
| Palác, obchod a občerstvení | Prodejna má méně výšek. V kabince zůstává jedna tlumená vrstva i během pozastavené simulace. U jídla je větší váha rozhovorů a občas cinkne sklo. Stejnou logiku využívají řetězce se zákazníky a obsluhou. |
| DupleX Praha, 6. patro | Na parketu má přednost stávající klubová scéna. K baru se přibližují hlasy, sklo zní od některého z hostů. Na schodech hovor ztmavne. Na terase se znovu otevře zvuk ulice se zohledněním výšky. Platí také pro ostatní sály podle jejich dispozic. |
| Zlínsko, léto, jasno, dopoledne | Z bodu x 136847, z 94470 směrem k x 136815 při stejném z postupně ubývá suchá tráva a sílí koruny. Zvuk větru sleduje stejnou fázi poryvu jako stromy. Nad vzdáleným hmyzem se s přestávkami ozývají bližší cvrčci. |
| Zlínsko, x 136219,2 a z 92146,7 | Při pohledu k severu je voda vpravo. Při otočení na jih se ozve zleva. Zdroj se počítá z nejbližšího bodu koryta, na všech mapách se stejným indexem potoků. Dosah je devět metrů od osy. Zakryté úseky a široké řeky do této vrstvy nepatří. |

Všechny hodnoty jsou volby pro tento prototyp. Rozmístění lidí vychází z přítomných postav, bez nejméně dvou lidí se hovor nespustí. Hlasům NPC uvolní místo automatické ztišení. Posuvník hlasitosti i volba namluvených hlasů se uplatňují také tady.

Ptáci se ozývají z bodů v mapovaných porostech v Česku a okolí Lutychu. Případná odpověď přijde z jiného místa nejméně 11 m od původního volání. Vyplašení stávajícího hejna zpěv na chvíli přeruší. V noci a za silného deště zpěv ustává. V zimě se ztiší koruny a mizí letní hmyz. Jde o zvukové ilustrace druhů, nikoli ověřené terénní nahrávky.

## Les a louka u Mikulovic, místní ověření 26. 12. 2026

V létě za jasného poledne jsem v Chromu na stejných dvou místech nahrál a poslechl přímý stereo výstup hry za filtrem kabiny. Hlasitost hry byla 80 %, bez rádia a hudby. Na obou místech mapa přiřadila správný porost s váhou 1. V původním lese se za 26 s jednou ozval kos. Na louce se dvakrát ozval cvrček ze stejné strany.

`nature.js` používá původní nahrávky. V lese zní dvě různě rychlé vrstvy korun, na mobilu jedna. Mezi nimi se z jednotlivých míst ozývají krátká zašustění. Ptáci střídají části frází, bližší a vzdálenější místa. Se vzdáleností ubývají výšky. Na louce má vzdálený hmyz vlastní pomalejší rytmus a místní cvrčci mění stanoviště. Při chůzi k východu podél z 4139 se kolem x 2376 obě prostředí prolínají.

| Poloha, pohled na sever | Před úpravou | Po úpravě | Nejvíc zdrojů po úpravě |
| --- | ---: | ---: | ---: |
| Les, x 2314, z 4139 | −44,4 dBFS | −34,5 dBFS | 4 |
| Louka, x 2454, z 4139 | −43,9 dBFS | −36,3 dBFS | 3 |

Tabulka uvádí RMS celého mixu v prvních 21 s stání. Následují 4 s chůze a zastavení. Vzorkovací frekvenci určil prohlížeč, původně 24 kHz a po úpravě 48 kHz. Provoz, poryvy a volání se při jednotlivých průchodech liší. V obou místech byl 95. percentil času aktualizace zvuků v JavaScriptu přibližně 0,1 ms. Na přechodu dosáhl 0,2 ms při nejvýše šesti zdrojích. Měření nezahrnuje výpočty na zvukovém vlákně. Ověření chování pokrývá také `tests/soundscapes-nature.test.mjs`.

## Proměnlivý vítr, navazující poslech 26. 12. 2026

I za jasného dne se střídá téměř bezvětří, vánek a silnější vítr. `sampleClimate` počítá relativní sílu větru ze společného času počasí. Hodnota 1 odpovídá původnímu pohybu stromů. Pozvolné změny mají časové kroky 74 a 29 sekund, kratší kolísání 11 sekund. Mezi vzorky se plynule interpoluje. Mlha vítr tlumí, srážky ho obvykle zesílí. Směr zůstává stejný.

Koruny, tráva i zvuk čtou `climate.wind`. Poryv u posluchače má stejnou prostorovou fázi jako pohyb korun. V klidu zeslábnou obě vrstvy lesa i šelest trávy, ustane blízké šustění. Ptáci a hmyz mají vlastní rytmus. Slabé vlnění vody a posun vyšších oblaků zůstanou i za bezvětří.

V místním Chromu jsem u Mikulovic nahrál a poslechl 57 sekund souvislého zesilování větru v lese a dvakrát 13 sekund na louce. Přímý výstup hry při 80 % hlasitosti, stereo 48 kHz, bez hudby a rádia. Pro každou ukázku jsem vybral začátek v průběhu počasí. Záznam pak běžel běžnou rychlostí. V lese kolem 46. sekundy krátce promluví kolemjdoucí.

V lese síla větru vzrostla z 0,018 na 1,15. V úsecích bez dalších hlasů prostředí zesílily samotné koruny z −76,3 na −33,2 dBFS RMS. Jde o součet jejich stop před výstupním filtrem během 6,5 s z prvních 12 s a 7,75 s z posledních 11 s. Na louce dosáhl celý herní mix v klidu −42,3 dBFS RMS a při silném větru −35,5 dBFS RMS.

Při záznamu ve WebGL se hodnoty síly větru pro stromy i trávu shodovaly s počasím při všech 1 103 kontrolách. Ve WebGPU jsem ověřil hodnoty odesílané do snímku při silném větru i následném utišení. V každé ukázce běžely nejvýše čtyři hlasy prostředí současně. Čas aktualizace zvuků v JavaScriptu v 95. percentilu činil 0,1 ms. Měření nezahrnuje výpočty na zvukovém vlákně ani cenu vykreslování. Prošlo 163 cílených testů včetně `tests/weather-wind.test.mjs`.

## Nahrávky a přehrávání

Dne 24. 12. 2026 jsem vytvořil 11 nehudebních ruchů přes ElevenLabs SFX v3 s výslovným modelem `eleven_text_to_sound_v3`. Celkem 94,1 s zadané délky a 1 035 kreditů. Všechny soubory leží v `public/assets/sounds/scapes/`. Při hraní se ElevenLabs nevolá.

- `gallery.mp3`, `bar.mp3`, `steps.mp3`, `glasses.mp3` pro interiéry.
- `meadow.mp3`, `cricket.mp3`, `canopy.mp3`, `brook.mp3` pro krajinu.
- `blackbird.mp3`, `tit.mp3`, `finch.mp3` pro kosa, sýkoru a pěnkavu.

Při prvním přehrání delší nahrávky se překryje začátek a konec až v délce 1,85 s. U hlasů se různé části prolínají ještě před opakováním. Směr krátkých zvuků je vztažený ke světu. Nové vrstvy využívají společný výstup a venkovní filtr, včetně útlumu kabiny. Původní déšť, vzlety ptáků, hudba a repliky zůstávají vlastními systémy hry.

Limit je šest zdrojů na počítači a čtyři na mobilu včetně doznívání. Na mobilu se po 30 s nečinnosti při další průběžné kontrole uvolní dekódované nahrávky. Ověření pokrývá `tests/soundscapes.test.mjs`, navazující testy zvuku a potoků i místní poslech v Chrome.
