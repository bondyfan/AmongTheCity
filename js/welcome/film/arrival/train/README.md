# Pendolino 681 pro příjezd do Pardubic

Vlastní model pro Among The City, 26. 12. 2026. Vznikl v Blenderu 5.1.0 pomocí `pendolino.py`. Soubor `681.blend` obsahuje editovatelnou karoserii včetně zasklení, světlometů, stěračů, krytu spřáhla, bočních oken a ploch pro potisk. Měřítko a členění vycházejí z [railfleet](../../../../railfleet/fleet.js). Tvar je autorská aproximace podle řady 680 a [herních předloh](../../../../railfleet/REFERENCES.md). Žádné převzaté 3D modely ani fotografie v texturách.

`681.bin` obsahuje pouze geometrii a paletu exportovanou z Blenderu. Vite zpracuje statickou cestu v `new URL` při balení. Uvnitř gzip je hlavička P681, délka JSON v little-endian uint32, JSON s paletou a počty prvků, potom pro každou skupinu vrcholy a indexy uint16. Vrchol má 10 bajtů. Pozice je ve třech int16 se škálami 2000, 8000, 8000 na metr, normála ve třech normalizovaných int8 a barva s povrchem je index uint8. Prohození os, dělení polygonů a normály řeší exportér.

Hra přidává podvozky, výbavu a nápisy v `coach.js`, zbytek včetně dveří, cílových tabulí, interiéru a strojvedoucího zůstává na vedoucím voze railfleet. Ostatních šest vozů používá původní vzdálené modely. Čekání na stažení nikdy nezastavuje film. Po střihu už se model během příjezdu nevymění.

## Opakování exportu a kontroly

Z kořene projektu nejprve ověřit kapacitu přes `"$HOME/.local/bin/atc-heavy" --status`. Kontrolu zopakovat samostatně před každým dalším příkazem. Při nedostupnosti úlohu odložit. Export znovu vytvoří oba soubory v tomto adresáři a přepíše ruční úpravy v `681.blend`.

```sh
"$HOME/.local/bin/atc-heavy" -- /Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --threads 1 --python-exit-code 1 --python js/welcome/film/arrival/train/pendolino.py
```

```sh
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=3072 --test --test-concurrency=1 tests/welcome-pendolino.test.mjs tests/welcome-film-arrival.test.mjs
```

```sh
"$HOME/.local/bin/atc-heavy" -- env PLAYWRIGHT_MODULE="/cesta/k/playwright-core/index.mjs" CAPTURE_DIR="/cesta/pro/snimky" node --max-old-space-size=3072 tests/welcome-pendolino-browser.mjs
```

Herní kontrola na WebGPU High ověří plochu a API před hodnocením. Pro porovnání obnoví v čase 4,325 s polohu a natočení kamery podle nejbližšího záznamu k původnímu snímku 179. Další záběry zachycují současnou kameru hry. Čas filmu při snímání stojí, takže průchod není měřením FPS.
