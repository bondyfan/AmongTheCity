# Plodiny na české mapě

Zdrojem je Ministerstvo zemědělství ČR, [Veřejné exporty dat LPIS](https://agrigis.gov.cz/portal/apps/storymaps/stories/99ddc665f57a4843b878e86c23e99b31), oddíl Plodiny. Použitá [data v EPSG 4258](https://agrigis.gov.cz/download/lpis/plodiny/GPZ_DP_2026-08-01_epsg4258.zip) platí k 1. 8. 2026. [Popis atributů, str. 6](https://agrigis.gov.cz/download/lpis/popis-atributu.pdf) rozlišuje deklaraci od geometrie zákresu.

## Rozsah

Z 411 246 zákresů celostátní sady má 283 087 přiřazenou jednu ze 17 skupin. Zákres může představovat jen část pole. U příbuzných plodin se používá stejný model. Vlčí mák se objevuje místy v obilí a častěji při jeho okrajích. LPIS eviduje zvlášť pěstovaný mák setý.

U zbývajících 128 159 zákresů se zachovává dosavadní zobrazení krajiny. Nejčastěji jde o dočasný travní porost (29 911), směs trav čeledi lipnicovité (26 079) a trávy pro ochranné pásy (21 233). Do této části patří i některé vzácnější plodiny.

Ve hře se opakuje osev z roku 2026. Výška, barva, kvetení, sklizeň, následné strniště či zpracování půdy jsou odhady pro českou krajinu. Při automatické sezóně se používá místní kalendář ze společného herního klimatu. Ručně zvolené roční období odpovídá 15. lednu, dubnu, červenci či říjnu. Sníh má přednost. Ozimy mohou před sněhem vyrůst, kukuřice v zimě chybí. Orientace řádků vychází z nejdelší hrany. Malé odchylky v termínech se počítají ze stabilního čísla zákresu.

## Data

Reprodukce v kořeni projektu s lokálním archivem MZe

```sh
"$HOME/.local/bin/atc-heavy" -- python3 scripts/crops/import.py /cesta/GPZ_DP_2026-08-01_epsg4258.zip
```

Skript používá pouze standardní knihovnu Pythonu. Vstup zůstává mimo veřejná data. Import převádí zeměpisnou šířku a délku podle českého manifestu a zaokrouhluje na půl metru. Seskupuje celé zákresy včetně děr do čtverců po 9,6 km. Každý dotčený čtverec obsahuje stejný tvar a směr řádků, takže sousední oblasti na sebe navazují. Výstup neobsahuje údaje o hospodářích ani identifikátory žádostí.

V adresáři `public/data/regions/cz/crops-2026/` je index a 877 binárních dlaždic komprimovaných pomocí gzip. Celkem zabírají přibližně 38 MB. Hra načítá dlaždice v okolí kamery. Za ATF1 následují záznamy ve formátu little endian. Skupina, úhel a varianta mají po jednom bajtu, počet prstenců dva bajty. Každý prstenec začíná počtem bodů uint32 a dvěma souřadnicemi int32 v půlmetrech. Zbývající body jsou přírůstky int16. Při změně ročníku ověřit číselník, pojmenovat novou složku podle ročníku a přepnout zdroj v `survey.js`.

## WebGPU

`js/webgpu/crops/` obsahuje načítání okolních oblastí, kalendář, tvary rostlin a vykreslení. Detailní maska používá krok 0,5 m a odečítá mimo jiné cesty, domy, vodu a lesy. Vzdálená maska používá krok 5 m, ve čtveřici sousedních vzorků se plynule mísí barvy porostu. Při letu se rozšíří záběr. Detailní porost se vykresluje po skupinách pomocí instancí ve výhledu kamery. Na střední kvalitě se do 2,95 m používají podrobné rostliny, do 12 m zjednodušené. Na vysoké kvalitě jsou vzdálenosti 5 a 23 m, na Ultra 6,5 a 30 m. Vypnutá tráva ponechá zbarvení polí. Stopy se uchovávají v omezené místní paměti, po změně dne či novém načtení hry zmizí.

## Kontrola

```sh
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=2048 --test --test-concurrency=1 tests/crops.test.mjs tests/seasons.test.mjs tests/webgpu-pasture.test.mjs
```

Pro záběry a měření spusť ve stejném režimu `node --max-old-space-size=3072 tests/crops-browser.mjs /cesta/k/vystupu`. Proměnná `PLAYWRIGHT_MODULE` přijímá cestu k lokálnímu modulu Playwright. Test používá jednu stránku, kontroluje aktivní plátno WebGPU a při ukončení zavírá prohlížeč i server. Pořizuje záběry se změněným datem a polohou kamery nad reálnou mapou. Pro kontrolu stop předává simulované kontakty čtyř kol.

V osmi sériích porovnává stejný výhled uvnitř červencové pšenice se zapnutou a potlačenou vrstvou plodin. V `crops.json` jsou časy v milisekundách. Hodnoty `p50` a `p95` měří interval mezi snímky celé hry. Hodnota `updateMedian` zachycuje přípravu rostlin na procesoru při stojící kameře. Když zařízení podporuje `timestamp-query`, obsahuje `worldPassMedian` dobu vykreslování hlavního průchodu scény na GPU. Měření je součástí testu a v běžné hře se nezapíná.
