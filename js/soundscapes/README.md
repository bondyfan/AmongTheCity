# Ruchy prostředí v Among The City

## Frankovo zadání z 24. 12. 2026

Realistické zvukové prostředí přímo ve hře. V nákupním centru a v klubu mají být trochu slyšet lidé, kteří se baví. V přírodě letní louka, les, potok a různí ptáci. Použít nejnovější model ElevenLabs SFX.

## Moje režijní volby pro místní poslech

| Kde poslouchat | Co se mění |
| --- | --- |
| Palác Pardubice, vstup z Masarykova náměstí | Přes šest vstupů proniká dovnitř ulice. V přízemí se během prvních osmi metrů uzavírá filtr. V pasáži je slyšet vzdálený hovor a občasné kroky kolemjdoucích. |
| Palác, obchod a občerstvení | Prodejna má méně výšek. V kabince zůstává jedna tlumená vrstva i během pozastavené simulace. U jídla je větší váha rozhovorů a občas cinkne sklo. Stejnou logiku využívají řetězce se zákazníky a obsluhou. |
| DupleX Praha, 6. patro | Na parketu má přednost stávající klubová scéna. K baru se přibližují hlasy, sklo zní od některého z hostů. Na schodech hovor ztmavne. Na terase se znovu otevře zvuk ulice se zohledněním výšky. Platí také pro ostatní sály podle jejich dispozic. |
| Zlínsko, léto, jasno, dopoledne | Z bodu x 136847, z 94470 směrem k x 136815 při stejném z postupně ubývá suchá tráva a sílí koruny. Zvuk větru sleduje stejnou fázi poryvu jako stromy. Hmyz zní v jednotlivých místech s přestávkami. |
| Zlínsko, x 136219,2 a z 92146,7 | Při pohledu k severu je voda vpravo. Při otočení na jih se ozve zleva. Zdroj se počítá z nejbližšího bodu koryta, na všech mapách se stejným indexem potoků. Dosah je devět metrů od osy. Zakryté úseky a široké řeky do této vrstvy nepatří. |

Všechny hodnoty jsou volby pro tento prototyp. Rozmístění lidí vychází z přítomných postav, bez nejméně dvou lidí se hovor nespustí. Hlasům NPC uvolní místo automatické ztišení. Posuvník hlasitosti i volba namluvených hlasů se uplatňují také tady.

Ptáci se ozývají z bodů v mapovaných porostech v Česku a okolí Lutychu. Případná odpověď přijde z jiného místa nejméně 11 m od původního volání. Vyplašení stávajícího hejna zpěv na chvíli přeruší. V noci a za silného deště zpěv ustává. V zimě se ztiší koruny a mizí letní hmyz. Jde o zvukové ilustrace druhů, nikoli ověřené terénní nahrávky.

## Nahrávky a přehrávání

Dne 24. 12. 2026 jsem vytvořil 11 nehudebních ruchů přes ElevenLabs SFX v3 s výslovným modelem `eleven_text_to_sound_v3`. Celkem 94,1 s zadané délky a 1 035 kreditů. Všechny soubory leží v `public/assets/sounds/scapes/`. Při hraní se ElevenLabs nevolá.

- `gallery.mp3`, `bar.mp3`, `steps.mp3`, `glasses.mp3` pro interiéry.
- `meadow.mp3`, `cricket.mp3`, `canopy.mp3`, `brook.mp3` pro krajinu.
- `blackbird.mp3`, `tit.mp3`, `finch.mp3` pro kosa, sýkoru a pěnkavu.

Při prvním přehrání delší nahrávky se překryje začátek a konec až v délce 1,85 s. U hlasů se různé části prolínají ještě před opakováním. Směr krátkých zvuků je vztažený ke světu. Nové vrstvy využívají společný výstup a venkovní filtr, včetně útlumu kabiny. Původní déšť, vzlety ptáků, hudba a repliky zůstávají vlastními systémy hry.

Limit je šest zdrojů na počítači a čtyři na mobilu včetně doznívání. Na mobilu se po 30 s nečinnosti při další průběžné kontrole uvolní dekódované nahrávky. Ověření pokrývá `tests/soundscapes.test.mjs`, navazující testy zvuku a potoků i místní poslech v Chrome.
