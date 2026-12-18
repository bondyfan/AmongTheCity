# Jak nahradit jednu budovu ručním modelem

České mapové dlaždice používají stejný postup. Při načtení odhadne
`js/czech-districts.js` podle domů a ulic v sousedních buňkách charakter
zástavby. Každá buňka má stranu 64 m. Na okraji dlaždice jsou k dispozici
jen sousedé z téže dlaždice. Jde o odhad a stejné mapové podklady vedou
ke stejnému výběru dekorací. Vzhled nevyžaduje obrázek ani volání AI
pro každý dům.

Pro jednotlivé výjimky otevři [katalog](../js/building-overrides.js).
Zelená brána, předbraní i Východočeské divadlo jsou funkční příklady.
Každý model má vlastní funkci v JavaScriptu. Katalog čte hlavní vlákno
i worker při vytváření geometrie, není potřeba měnit mapová data.
Prohlížeč nemá editor ani import GLB.

## 1. Najdi půdorys

Z kořene projektu spusť příkaz s herními souřadnicemi X a Z v metrech.
X roste k východu a Z k jihu. Tyto dva příklady ukážou bránu a divadlo.

```sh
node scripts/inspect-building.mjs 1565.4 -700.4
node scripts/inspect-building.mjs 1550.2 -568.4
```

Skript vypíše nejvýše tři místní kandidáty, nejdřív půdorysy obsahující bod
(`inside`). Zkontroluj polohu, plochu, název a `override`. Ten uvádí i již
existující model z jiné sady. Pokud dům vlastní ruční model má, uprav ho.
Pro nový model zkopíruj objekt `selector`. Hledej `hits: 1` i po změně mapy.
Při více shodách zpřesni poloměr nebo toleranci. Když bod leží na nádvoří,
může být nejbližší dům až druhý ve výpisu.

- `at` je těžiště vnějšího obrysu, `area` jeho plocha v m². Pořadí budovy v souboru se může měnit.
- `r` udává přípustný posun v metrech. `tol: 0.1` dovolí změnu plochy o 10 %. Skript navrhuje 2 m a 10 %, výchozí hodnoty registru jsou 9 m a 30 %.
- Volitelné `kind` musí souhlasit s typem. `name` se kontroluje, pokud mapový záznam nese název. `sky` označuje zvýšený díl. Pro bránu stojící na terénu, kterou mapa někdy zvedne nad průjezd, použij místo něj `lifted: true`.

## 2. Přidej model

Vlastní soubor v `js/` může pro první kontrolu použít tento jednoduchý objem.
Výšky jsou v metrech nad místním terénem. Obrys a nádvoří mají souřadnice ve světě.

```js
import { K } from './landmarkskit.js';

export function buildAtelier(kit, f, l) {
  kit.set(0xdacdb8, K.plaster);
  kit.ringWalls(f.o, 0, l.top);
  for (const hole of f.i ?? []) kit.ringWalls(hole, 0, l.top, null, true);
  kit.set(0x65594f, K.metal);
  kit.cap(f.o, f.i ?? [], l.top);
}
```

Importuj funkci v `js/building-overrides.js` a do `BUILDING_OVERRIDES` přidej
položku tvaru `{ ...selector, id: 'mesto-atelier', top: 8.5, build: buildAtelier }`.
Za `...selector` dosaď konkrétní pole z výpisu. Zvol jedinečné stabilní `id`.
Pro model natočený podle ulice použij `fitFrame` stejně jako
[v divadle](../js/landmarks-divadlo.js). Ve funkci nepoužívej DOM, síť,
hodiny ani Math.random. Jde o geometrii společnou pro všechny hráče.

## 3. Zkontroluj kolize a vykreslení

Ruční model má přednost před regionálním modelem, značkovým obchodem i generátorem.
Stejná volba platí zblízka i zdálky. Hra pod modelem nevytvoří druhou fasádu
ani generický interiér. Výchozí kolizi tvoří půdorys bez nádvoří do výšky
`top`. Pro průjezd nebo stupňovanou budovu přidej `solids(f, l)`, která vrátí
pole dílů `{ ring, holes, bot, top }`. Spodní hrana `bot` dovolí podchod.
Příklady jsou `branaSolids` a `divadloSolids`. Sousední díl, který už zahrnuje
tentýž model, může dostat samostatný přesný záznam s `hide: true`.
Takový díl nemá vlastní geometrii ani kolizi.

```sh
node --test tests/czech-districts.test.mjs tests/landmarks.test.mjs
```

Znovu spusť inspekci a ověř, že `override` ukazuje správné ID. Po obnovení
hry obejdi model, zkus průchody a návrat z dálky. Když se půdorys po aktualizaci
mapy změní za hranice tolerance nebo položku smažeš, hra obnoví standardní výběr
modelu. Při aktualizaci mapy proto znovu spusť i test jednoznačnosti shody.

## Automatické zpracování českých náměstí

Při načtení české dlaždice hledá [průzkum náměstí](../js/town-squares.js)
skupiny zpevněných cest se společným názvem náměstí nebo návsi. Potřebuje
alespoň čtyři body, údaj o dlažbě nebo pěší zóně a dostatečně kompaktní
obvod. Zapojí také bezprostředně navazující parkoviště. Malé nebo příliš
protáhlé útvary přeskočí. [Povrch](../js/sealed.js) vylučuje mapovanou
zeleň, vodu, půdorysy domů a strmé svahy. Chybějící údaje nebo náměstí
rozdělené mezi zdrojové dlaždice mohou vést k neúplnému odhadu.

Domy při okraji využívají střed náměstí pro volbu průčelí. U kostelů,
radnic, kašen a sloupů navíc [generátor](../js/town-landmarks.js) vybere
podle typu, názvu a rozměrů vhodný model. Přednost má vždy ruční model,
následují obchodní řetězce, pak generované dominanty a běžné domy.
Půdorys a název vycházejí z dat. Počet věží, jejich výška, ozdoby a
podoba oken jsou odhady. Přesnou repliku památky lze přidat do katalogu.

[Lokální mapa](../js/street-light.js) uchovává na 192 × 192 metrech
kolem kamery výšky budov a zastínění u země. Sklo z ní odhaduje obrysy
protějších fasád. Polohy oken v odrazu jsou přibližné a pohybující se
objekty v ní nejsou. Detailní listy má současně až 32 blízkých stromů.
Nízká kvalita vynechává mapu i detailní listy.

Pro kontrolu spusť z kořene repozitáře
`node --max-old-space-size=4096 --test tests/town-squares.test.mjs tests/czech-districts.test.mjs`.
Testy používají skutečnou dlaždici Chrudimi a kontrolují i přenos dat
mezi vlákny a přednost ručních modelů v Pardubicích.
