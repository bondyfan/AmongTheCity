# Řeznictví v mapových datech

Lokální kontrola z 28. 12. 2026 zahrnuje všechny čtyři aktivní manifesty.
Počty popisují místa v mapě. Neříkají, zda má konkrétní obchod dnes otevřeno.

| Oblast | Dílce | Budovy s oborem | Body s oborem | Jen název | Jen PBF | Po sloučení | Výlohy | Bez výlohy |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Česko | 3 704 | 456 | 387 | 3 | 97 | 904 | 797 | 107 |
| Lutych | 16 | 27 | 12 | 0 | 0 | 32 | 28 | 4 |
| Mahé | 21 | 3 | 5 | 0 | 0 | 4 | 4 | 0 |
| Space Coast | 36 | 0 | 0 | 0 | 0 | 0 | 0 | 0 |
| Celkem | 3 777 | 486 | 404 | 3 | 97 | 940 | 829 | 111 |

## Podklady a ztráty

V sedmi místních českých extraktech v `data/raw-osm` je po odečtení
118 překryvů 531 prvků `shop=butcher`. Jde o 514 uzlů a 17 uzavřených cest
(14 budov a tři vnitřní jednotky). Další regiony mají k dispozici výsledné
mapy. Původní PBF chybí také pro část české mapy. Starší mezivýsledky
`data/raw-region` obsahují 350 různých prvků, všechny už v PBF.
V `public/data/tiles` bylo 190 budov a 174 bodů s oborem, bez další
samostatné lokality. Tyto starší vrstvy se do součtu znovu nepřičítají.

Filtr ve `scripts/lib/venues.mjs` dříve vyžadoval jméno nebo značku.
Při přenosu jména na dům se navíc vytrácela poloha bodu. Import nově
zachová samostatný bod včetně dostupného patra a vnitřního umístění.
V již dodaných mapách obnovuje polohy doplněk `butchers.json`.
Vrací 76 provozoven z původních dat, které v mapě chyběly.
U 88 výloh bez jména používá místní označení oboru.

## Přiřazení a omezení

Průzkum spojí bod s nejmenším použitelným půdorysem mimo nádvoří,
případně s jednoznačnou přilehlou stěnou. Bod i dům mohou patřit jiným
dílcům. Jednotku a nový herní bod vlastní dílec se stěnou. Původní
indexy ostatních prvků se nemění. U dvou bodů Makovec v Senimu chybí
doklad o dvou prodejnách, proto se použije jediný bod s doloženým přízemím.

U 331 výloh je k dispozici bod ve výsledné mapě a u dalších 286 poloha
uzlu z PBF. U 212 výloh je podkladem jen půdorys. Fasáda a poloha dveří
jsou vždy odvozené z geometrie, ulice a překážek. Kontrola vynechává
společné stěny a hlavní vchody. Od prostoru před dveřmi hledá cestu
k ulici v okruhu 34 m na mřížce s krokem 0,5 m. Počítá se zdmi,
ploty, kolejemi, vodou, stromy a mobiliářem. Nezohledňuje výškový
profil, dynamické překážky ani dodatečné herní objekty. Nemůže zaručit
průchodnost ve všech stavech běžící hry. Interiéry používají společný
model s pultem a váhou. Vstup na E funguje jako návštěva samostatné jednotky.

Bez výlohy zůstávají místa bez vhodné stěny (18), hluboko uvnitř budovy
(18), možné pulty a sdílené prodejny (17), rozporné obory (14), chybějící
nebo nejednoznačné půdorysy (12), vnitřní jednotky a jiná podlaží (8),
výrobní provozy (7), nepotvrzená starší jména (7), zvláštní modely nebo
nevhodné stavby (4), příliš velké budovy bez polohy prodejny (3)
a místa bez doložitelné cesty z ulice (3). V Klíčanech leží bod
`n8312159119` a budova na různých dílcích za uzavřeným plotem.
V mapě zůstává jediný bod, nový vchod se tam nevytváří.

## Opakování kontroly

Z kořene projektu se sedmi původními PBF. Před každou úlohou ověř volný
slot. Kontrola porovnává vygenerovaný obsah s uloženými doplňky. Volba
`--write` obnoví pouze doplňky a `--report cesta.json` uloží seznam míst.

```sh
"$HOME/.local/bin/atc-heavy" --status
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=3072 scripts/survey-butchers.mjs
"$HOME/.local/bin/atc-heavy" --status
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=3072 --test --test-concurrency=1 tests/butchers.test.mjs
```

Herní kontrola `tests/butchers-browser.mjs` vyžaduje stejný postup se
slotem, Playwright Core (případně cestu v `PLAYWRIGHT_MODULE`), místní
Chrome s WebGPU a výstupní adresář jako první argument. Přesune hosta
ke dveřím a nastaví kameru pro vnější záběr. Vstup, chůzi a návrat ovládá
klávesnicí. Vnější síť je zablokovaná.

Mapová data © [přispěvatelé OpenStreetMap](https://www.openstreetmap.org/copyright), ODbL 1.0.
