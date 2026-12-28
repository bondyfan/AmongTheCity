# Ověření hry na nativním WebGPU

Test spustí volnou hru přes `startGame` v `js/main.js`. Svět sestaví běžný
herní kód včetně načítání okolí, postav, provozu, počasí a vegetace.
Web i nativní WebGPU vytvářejí vzdálené koruny ze stejných blízkých modelů
v `js/webgpu/crown-bake.js`. Změna kvality obnoví atlas přímo na GPU.

Node.js používá Dawn, na Windows přes D3D12 a na Macu přes Metal.
Pro obsluhu DOM ze skutečného `index.html` slouží jsdom a pro dekódování
obrázků a textury z 2D plátna Skia. Test nepotřebuje Chromium, prohlížeč
ani WebGL. Lokální soubory čte z `public/`. Letecké podklady ČÚZK načítá
přes stejnou službu WMS jako hra, takže ověření vyžaduje síť.

## Spuštění

Z kořene repozitáře nainstaluj závislosti testu s Node.js 22 nebo novějším.

```sh
npm ci --prefix tests/native-webgpu --ignore-scripts
```

Na Windows se při přítomnosti RTX upřednostní pojmenovaný adaptér RTX.
Bez něj zůstává standardní předvolba vysokého výkonu ze hry. Běžný test
odmítá softwarovou grafiku. Kontrola ve Windows CI s parametrem
`--warp` ověřuje, že použitým adaptérem je Microsoft WARP.

```powershell
node --max-old-space-size=3072 tests/native-webgpu/check.mjs "$env:TEMP\Pardubice.png"
```

Na Macu nejprve ověř volné místo pro náročnou úlohu.

```sh
"$HOME/.local/bin/atc-heavy" --status
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=3072 tests/native-webgpu/check.mjs "$TMPDIR/Pardubice.png"
```

## Porovnání s webem

`station()` ze souboru `scene.mjs` nastavuje hosta v Pardubicích, postavu,
letní počasí, předvolbu Vysoká a rozlišení 1×. Pro referenční záběr z webu
použij prázdný testovací profil, viewport 1280 × 720 a před prvním načtením
vlož `station` přes `page.addInitScript(station)`. V režimu hry ověř aktivní
WebGPU a shodný čas nastav přes `overrideTod(.53)` z `js/worldclock.js`.
Po zmizení `#enter-overlay` počkej na `__atc.scene.userData.grass.ready`.
Srovnávej samotné plátno `#atc-webgpu`. Chodci, vozidla, póza, vítr a fáze
animací závisejí na průběhu simulace.

Nativní kontrola čeká na obě vrstvy trávy a kontroluje i jejich počty
ve vykreslovacích příkazech. Vyžaduje také blízké stromy, atlas korun,
letecký podklad v záběru, postavy, provoz, stíny a aktivní barevné úpravy.
První snímek slouží k zavření načítací obrazovky. Do PNG se uloží až
následující záběr z GPU textury.

Jde o kontrolu 3D obrazu mimo okno. Neověřuje výkon, DLSS, ovládání,
zvuk ani vykreslení HTML rozhraní. Pomocné portréty pro vzdálenou posádku
aut se ve variantě bez prohlížeče zatím nepřipravují. Nativní test nemá
pracovní vlákna pro stavbu města a využije synchronní cestu běžné hry.
