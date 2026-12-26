# Letní břeh v Among The City

Žáby se ozývají z okraje stojaté vody. U rybníka se za soumraku častěji střídají dva hlasy z různých míst. Za slunečného dne jsou na loukách a okrajích lesa slyšet cikády. Večer přebírají u vody jejich místo cvrčci. V zimě tyto hlasy utichnou.

Při šplouchnutí ryby se ze stejného místa ozve zvuk, vyletí kapky a hladina se rozvlní. Hra rozlišuje drobné nabírání u hladiny a silnější plácnutí ocasem. Po příchodu k vhodnému břehu se první událost naplánuje za 5–14 s běžící simulace, další za 17–44 s. Nedávný dopad do vody, loď, plavec nebo prudký déšť ji mohou odložit. Při ztlumení zvuku kapky a vlny zůstávají. Samostatný model ryby se nevykresluje.

Poloha vychází z obrysu vodní plochy, směru proudu a břehu používaného loděmi. Pro poslech není nutné nastavení Ultra. Krátké ruchy sdílejí s ostatními zvuky přírody filtr kabiny, útlum během řeči, směrování a limit současně hrajících zvuků. Přímý zvukový zdroj běží v aktuální herní relaci.

## Zvukové soubory

Nové ruchy jsem připravil 26. 12. 2026 pomocí Sound a vybral jsem úseky podle poslechu. Jde o vytvořené zvukové ilustrace. Druhy zvířat ani původ konkrétní lokality z nich nelze určit.

| Soubor v public/assets/sounds/scapes | Materiál |
| --- | --- |
| pond-frog.mp3 | Pět hlasových úseků ze dvou zdrojů |
| fish-rise.mp3 | Dvě různě silná šplouchnutí |
| cicada.mp3 | Dva úseky s odlišným rytmem |
| cricket.mp3 | Dřívější ukázka cvrčků, kterou používá i louka |

Začátky a délky úseků v sekundách určuje `js/soundscapes/pond.js`. Při výměně zdrojů je třeba je znovu nastavit. Události a jejich vazbu na hladinu kontroluje `tests/pond-life.test.mjs`.

## Kontrola 26. 12. 2026

V místním běhu prošlo všech 100 testů vody, mokřadů, lodí, prostorového zvuku a WebGPU. Pět nových testů pokrývá také Bohdanečský rybník, shodu polohy zvuku s kapkami a daty pro oba renderery, změny denní doby, zimu a opuštění břehu.

Všechny tři nové soubory jsem po převodu na MP3 poslechl. Místní ochrana Macu při zvýšeném tlaku na paměť odmítla spustit záznam celé scény. Zbývá posoudit výsledný mix přímo při hře a viditelnost vlnky vedle orobinců.
