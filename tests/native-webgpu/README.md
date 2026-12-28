# Ověření společného WebGPU rendereru

Test načte přímo `js/webgpu/renderer.js`, shadery, předvolbu Vysoká z
`js/settings.js`, datové dlaždice, generátor města a model auta ze hry.
Používá Node.js, nativní Dawn a Skia pro textury z 2D plátna. Na Windows
vyžaduje D3D12, na Macu Metal. Výstupem je snímek z GPU textury 1280 × 720.
Tento adresář neobsahuje další herní smyčku ani kopii herních dat.

Z kořene repozitáře nainstaluj závislosti testu s Node.js 22 nebo novějším.

```sh
npm ci --prefix tests/native-webgpu --ignore-scripts
```

Na Windows se při přítomnosti RTX upřednostní pojmenovaný adaptér RTX.
Bez něj zůstává standardní předvolba vysokého výkonu ze hry. Běžný test
odmítá softwarovou grafiku. Pouze kontrola ve Windows CI povoluje WARP
přes parametr `--warp`. Úspěch tohoto testu není měření FPS ani zkouška DLSS.

```powershell
node --max-old-space-size=3072 tests/native-webgpu/check.mjs "$env:TEMP\Pardubice.png"
```

Na Macu nejprve ověř volné místo pro náročnou úlohu.

```sh
"$HOME/.local/bin/atc-heavy" --status
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=3072 tests/native-webgpu/check.mjs "$TMPDIR/Pardubice.png"
```

Záběr pokrývá vybrané bloky kolem nádraží. Neobsahuje online podklady,
všechny vrstvy živého světa, provoz, nabídky, zvuk, ovládání ani prezentaci
v nativním okně. Zpětné čtení snímku do PNG patří pouze do tohoto testu.
