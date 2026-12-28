# Ověření nativní hry

[Spuštění, ovládání a měření FPS](../../desktop/native/README.md)

Herní kód se spouští přímo přes `startGame` z `js/main.js`. Na obou
platformách staví stejný svět, obsluhuje pohyb i vozidla a používá
`js/webgpu/renderer.js`. Desktop připojuje SDL3, WebGPU Dawn, události
klávesnice a myši, zvuk, datové soubory a nativní HUD. jsdom poskytuje
objekty z herního HTML. Textury kreslí Skia. WebGPU skládá svět a HUD do výsledné
textury. Hra přenáší hotové snímky přes dva střídavé buffery do okna SDL.
Měření počítá předané snímky a zahrnuje i čas potřebný k přenosu.

Na Windows se z nabídky adaptérů D3D12 vybírá celé jméno RTX a před
spuštěním se kontroluje výrobce. Pokud nalezená RTX selže, test na to
upozorní. Bez RTX mají přednost další vyhrazené karty, poté integrovaná
grafika. Softwarový adaptér je přípustný pouze při zkoušce s přepínači
`--check --warp`. Na Macu je aktivní Metal.

## Zkoušky

Z kořene repozitáře s Node.js 22.22.3 nebo novějším nainstaluj závislosti.

```sh
npm ci --prefix desktop/native --ignore-scripts
```

Na Macu zkontroluj kapacitu a spusť jeden test přes místní správu zátěže.

```sh
"$HOME/.local/bin/atc-heavy" --status
ATC_OUTPUT="$TMPDIR" "$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=3072 desktop/native/main.mjs --check
```

Na Windows se dá ověřit hardwarová cesta přímo ze zdrojů.

```powershell
node --max-old-space-size=3072 desktop/native/main.mjs --check
```

Kontrola aktivního WebGPU je podmínkou vyhodnocení. Test kontroluje
postavy, počet bloků, obě vrstvy trávy v příkazech pro GPU, blízké stromy,
atlas vzdálených korun, stíny, barevné úpravy a letecké podklady ČÚZK.
Pak přes stejné obsluhy vstupů jako v běžícím okně zkouší pauzu, nástup
do auta, zapalování, rozjezd a pohled z kabiny. Obrázky `Pardubice.png`
a `Ride.png` čte z výsledné textury WebGPU. Po simulované jízdě
proběhne ještě 30sekundové měření ve skutečné herní smyčce. Zvuk má během
testu tichý výstup.

Pro webovou referenci vlož `station` z `desktop/native/scene.mjs` před
načtením stránky přes `page.addInitScript(station)`, použij nový profil,
viewport 1280 × 720 a nastav `overrideTod(.53)` z `js/worldclock.js`.
Ověř aktivní WebGPU, zmizení `#enter-overlay` a `__atc.scene.userData.grass.ready`.
Pózy, fáze animací, vítr a provoz se liší podle průběhu simulace.

## Balení

Windows workflow `native-play.yml` sestaví jeden EXE pro x64, spustí z něj
stejnou kontrolu s WARP a po úspěchu uloží EXE i oba snímky. Používá
Python 3.11+, Go 1.24+, npm a Node.js. Příkaz pro sestavení na Windows
po instalaci závislostí je `python desktop/native/package.py AmongTheCity-Native.exe`.
Použij čistou pracovní kopii, při balení vznikají soubory prostředků Windows.
Spouštěč rozbaluje data do složky podle otisku balíčku. Při prvním rozbalení
kontroluje SHA-256 obsahu. Otisk nenahrazuje digitální podpis vydavatele.
