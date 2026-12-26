# Letní břeh v Among The City

Žáby se ozývají z okraje stojaté vody. U rybníka se za soumraku častěji střídají dva hlasy z různých míst. Za slunečného dne jsou na loukách a okrajích lesa slyšet cikády. Večer přebírají u vody jejich místo cvrčci. V zimě tyto hlasy utichnou.

Při šplouchnutí ryby se ze stejného místa ozve zvuk, vyletí kapky a hladina se rozvlní. Hra rozlišuje drobné nabírání u hladiny a silnější plácnutí ocasem. Po příchodu k vhodnému břehu se první událost naplánuje za 5–14 s běžící simulace. Po běžném šplouchnutí následuje pauza 17–44 s, po výskoku 25–55 s. Nedávný dopad do vody, loď, plavec nebo prudký déšť mohou událost odložit. Při ztlumení zvuku kapky a vlny zůstávají.

Zhruba čtvrtina pokusů o šplouchnutí může přejít ve výskok 3D ryby, pokud je celá dráha nad volnou vodou. Ryba při letu mrská ocasem, otáčí se po tečně k dráze a při návratu pod hladinu vyvolá silnější šplouchnutí.

Poloha vychází z obrysu vodní plochy, směru proudu a břehu používaného loděmi. Pro poslech není nutné nastavení Ultra. Krátké ruchy sdílejí s ostatními zvuky přírody filtr kabiny, útlum během řeči, směrování a limit současně hrajících zvuků. Přímý zvukový zdroj běží v aktuální herní relaci.

## Zvukové soubory

Nové ruchy jsem připravil 26. 12. 2026 pomocí Sound a vybral jsem úseky podle poslechu. Jde o vytvořené zvukové ilustrace. Druhy zvířat ani původ konkrétní lokality z nich nelze určit.

| Soubor v public/assets/sounds/scapes | Materiál |
| --- | --- |
| pond-frog.mp3 | Pět hlasových úseků ze dvou zdrojů |
| fish-rise.mp3 | Dvě různě silná šplouchnutí |
| cicada.mp3 | Dva úseky s odlišným rytmem |
| cricket.mp3 | Dřívější ukázka cvrčků, kterou používá i louka |

Začátky a délky úseků v sekundách určuje `js/soundscapes/pond.js`. Při výměně zdrojů je třeba je znovu nastavit. Události a jejich vazbu na hladinu kontrolují `tests/pond-life.test.mjs` a `tests/inland-motion.test.mjs`.

## Jednorázový záběr u rybníka

Po usazení kamery nad viditelnou vodou zavolej před prvním krokem simulace jednou `__atc.waterPlay.jumpFish(__atc.camera)`. Návratová hodnota `true` potvrzuje výběr dráhy. Při nevhodném výhledu, silném dešti, zimě nebo již běžícím záběru vrací volání `false`. Při 60 krocích po 1/60 s se ryba vrátí do vody zhruba po 0,65 s. Zvuk spustí událost `__atc.waterPlay.pond.rise` ve stejném kroku jako kapky a kruh. Výpočet směru a vzdálenosti tohoto zvuku vychází z polohy kamery, i když hráč stojí na jiném břehu. Pro záznam zvuku musí být herní zvuk odemčený a hlasitost nad nulou.

## Kontrola 26. 12. 2026

V místním běhu prošlo všech 100 testů vody, mokřadů, lodí, prostorového zvuku a WebGPU. Pět nových testů pokrývá také Bohdanečský rybník, shodu polohy zvuku s kapkami a daty pro oba renderery, změny denní doby, zimu a opuštění břehu.

Všechny tři nové soubory jsem po převodu na MP3 poslechl. Místní ochrana Macu při zvýšeném tlaku na paměť odmítla spustit záznam celé scény. Zbývá posoudit výsledný mix přímo při hře a viditelnost vlnky vedle orobinců.

Při následné kontrole ve WebGPU ve stejný den se podařilo zaznamenat mix hry i hladinu. U orobinců byl vidět výskok a po něm rozpínající se kruhy. Při 60 krocích po 1/60 s spustil dopad na 39. snímku jediný úsek `fish-rise`. V záznamu z hlavního výstupu hry bylo šplouchnutí slyšet spolu s hmyzem. Noční žáby a poslech přes reproduktory tato kontrola nepokrývala. Rozšířená sada 119 cílených testů prošla.
