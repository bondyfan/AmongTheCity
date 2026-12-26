# Praha hlavní nádraží

Lokální model exteriéru podle stavu doloženého v roce 2026. Budovy jsou vlastní geometrie v metrech. Fotografie a plány slouží pouze k porovnání. Žádné obrazové podklady se nenačítají do hry.

## Podklady

- [Navigace k Fantově budově, vládní konferenční web](https://konference.gov.cz/media/4213/download/Navigace_Fantova_budova_CZ.pdf?v=1). Plán a pohledy na vstup ze sadů, Wilsonovu, K+R, zastřešení dveří a první nástupiště. PDF vzniklo v dubnu 2026, u jednotlivých fotografií není známé datum pořízení.
- [Ministerstvo dopravy, 16. června 2026](https://md.gov.cz/Media/Media-a-tiskove-zpravy/Restauratori-vraci-lesk-dalsi-casti-Fantovy-budovy). Průběh obnovy Fantovy budovy. Model zachycuje opravený exteriér.
- [Technický popis rekonstrukce zastřešení, EXCON](https://www.excon.cz/file_download/426). Dvě lodě po 33 m, výška 18 m a rozteč vazeb 11,4 m. Dvacet polí modelu pokrývá 228 m podél kolejí, údaje o celé hale uvádějí 233 m.
- [Vrchlického sady, březen 2026](https://www.novinky.cz/clanek/domaci-zpravy-hlavni-mesto-praha-do-prazskeho-sherwoodu-se-po-opravach-vratila-cast-lavicek-da-se-na-nich-hure-polehavat-40568924). Rozdělení sedáku do tří částí. Počet a souřadnice laviček v modelu vycházejí z herní mapy, článek popisuje jen část obnoveného mobiliáře.
- [Wilsonka](https://www.restauracewilsonka.cz/) a [starší fotografie parku](https://zpravy.aktualne.cz/vrchlickeho-sady-hlavni-nadrazi-praha/r~64f883088dd511ee8b4e0cc47ab5f122/r~21f90a4c8db111eebc030cc47ab5f122/) doplňují podobu předprostoru.

## Umístění a zjednodušení

Česká dlaždice `-20_-2` obsahuje půdorysy, trasy, koleje a mobiliář. Soubor `plan.js` odvozuje místní osy od dlouhé hrany zastřešení. Souřadnice `u` roste k Vinohradům, `v` směrem do sadů. Při změně mapy zkontrolujte výběr 12 půdorysů, tří záhonů a osmi cest v `tests/praha-hln.test.mjs`.

Výšky 203 m u parku a 210 m u magistrály jsou přibližné herní úrovně. Kvůli výškové mřížce terénu se sklon schovává pod střechou a poslední obslužná ulička na parkovišti je o několik metrů blíž k Wilsonově. Osy Wilsonovy i kolejí zůstávají na mapových souřadnicích. Šířky cest a nástupišť, rozměry dveří, dekor, barvy, texty a polohy jednotlivých směrovek a provozoven jsou rekonstrukcí podle pohledů. Nejsou modelována dočasná stavební opatření ani budoucí přestavba.

Ze sadů lze vstoupit do mělkého vestibulu a vystoupat po dvojici venkovních schodišť. Z Wilsonovy vede zjednodušený průchod středem historické budovy na první nástupiště. Skleněné válce, ostatní interiéry, podchody a metro nejsou dalšími průchozími cestami.

## Vykreslení

Pevná architektura se zpracovává s okolními budovami ve workeru. Sklo sdílí jeden mesh. Poblíž hráče se přidá jedna textura pro štíty, hodiny a značení a skupiny instancí pro vybavení. Ultra včetně vlastní předvolby odvozené od Ultra doplňuje jemná madla a nosníky a listy v záhonech. Kolize a pochozí plochy jsou na předvolbě nezávislé.
