# Úvodní stránka Among The City

Vite obsluhuje dva dokumenty. Na `/` je prohlídka z `index.html`.
Odkaz Hrát otevře `/hra` (`hra.html`). Stejný dokument používá
i nainstalovaná hra a jako šablonu jej čte nativní klient.
Původní odkazy na režimy a výzvy se předávají včetně parametrů a fragmentu.
Kotvy prohlídky mají vlastní názvy, například multiplayer má `#parta`,
protože `#multiplayer` otevírá přímo herní nabídku.

První obrázek a popis kapitoly jsou v HTML. Další záběry, výřez pro
úzkou obrazovku a texty k aktivitám určuje `js/landing.js`. V adresáři
`public/assets/landing` má každý volitelný snímek také náhled `-mini.webp`
široký 256 px. Velký snímek se při přepnutí načte před výměnou pozadí.

## Původ snímků

Všech 22 scén vzniklo 1. 1. 2027 v místní hře speciálně pro stránku.
Každá má dva samostatné záběry. Široká verze má 2560 × 1440 px a verze
`-portrait.webp` má 1200 × 1800 px. Prohlížeč vybírá zdroj podle poměru
stran pomocí `picture`. První snímek každé kapitoly je v HTML, další
vytváří `makeShot` v galerii. Miniatury pocházejí ze široké verze.

Před každou expozicí se ověřovalo aktivní zařízení WebGPU a vlastní
nastavení vycházející z Ultra. Měřítko bylo 2×, stíny 4096 px, dohled
6 bloků, budovy 450 m, detaily ulic 600 m a stromy 220 m. Kamera měla
skrytý HUD. Pro některé scény byly rozmístěny herní postavy a vozidla,
včetně srazu party na Pernštýnském náměstí. Akční záběry využívají
herní efekt hloubky ostrosti s nastavením vzdálenosti, ohniska a clony.
Úpravy kamery a ostření platily jen při focení.

Na Karlově mostě je kamera nízko za dvojicí cyklistů a ostří na bližšího
jezdce. Dlažba mostu i travnatý svah Kunětické hory používají stejné
materiály jako při hraní (`js/webgpu/charles-bridge.js` a
`js/kuneticka/surface.js`).

Obě fotografie party používají herní jmenovky z `js/nametags.js`.
Přezdívky jsou ilustrační a jsou součástí snímků. Při focení na výšku
bylo potřeba změnit rozestupy mezi postavami, aby se nápisy nepřekrývaly.

Na úvodní fotografii `praha.webp` je Týnský chrám za podvečerního
světla. Kamera v metrech hry `(-95664, 198, -6157)` míří na
`(-95554, 235, -6220)`, svislý úhel je 52°. Při dalším focení panoramat
ověř i načtení vzdáleného terénu. Samotné nastavení Ultra nezaručí,
že po přesunu kamery hra stihla zpracovat všechny části mapy.

| Část | Záběry |
| --- | --- |
| Úvod | Staroměstské náměstí, třída Míru, terasa Duplexu, Kunětická hora |
| Svět hry | Karlův most, čluny na Vltavě, jelen na lesní cestě, odlet z Pardubic |
| Za volantem | Noční závod, první setkání s Kubou, autosalon, motorka na sněhu |
| Život ve městě | Parket Duplexu, barbershop COCO, McDonald’s, návštěva na Dubině |
| Akce | Gripen nad Prahou, vrtulník nad mostem, policejní hlídky, zásah domu |
| Multiplayer a závěr | Sraz u auta, Staroměstské náměstí za soumraku |

Písmo Montserrat je přiložené ve dvou sadách znaků z balíčku
`@fontsource-variable/montserrat` 6.0.2. Licence je v `Montserrat-OFL.txt`.

## Ověření

S nastavenou cestou `PLAYWRIGHT_MODULE` k playwright-core lze náhledy uložit
do `CAPTURE_DIR`. Test používá jednu stránku a po sobě zavře prohlížeč i server.

```sh
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=3072 tests/landing-browser.mjs
```
