# Among The City • zvuky zbraní a Anti Strike

Výstřely v `public/assets/sounds/atc_*.mp3` jsou vlastní mixy nahrávek [The Free Firearm Sound Effects Library](https://github.com/PanderMusubi/sound-effects-library-weapons) od Still North Media (Ben Jaszczak, Brian Nelson, Kevin Heras a Matthew Nanney), vydané pod [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Zdrojem je [Prepared SFX Library](https://www.mediafire.com/file/gh6e02cvj8x75fr/Prepared_SFX_Library.zip/file), 96 kHz / 24 bitů.

## Vlastní výstřely hráče, 26. 12. 2026

Každá z 18 zbraní má dva stereofonní záběry. R-1 používá původní zvuk motoru a krátký nástup z nové M3. Ve městě i v Anti Strike se při další ráně střídají dva různé záznamy stejné zbraně, například `atc_p12.mp3` a `atc_p12_b.mp3`. Změnu rychlosti přehrávání do ±2,2 % hra přidá až při výstřelu. Pokud je připravený jen jeden záběr, zazní okamžitě. Při chybě obou se použije krátká syntetická náhrada.

Společný mix 17 zbraní vychází přímo ze zdrojových nahrávek. Spojuje ostrý začátek, o něco pozdější druhý mikrofon, společné basy pro oba kanály a přirozené odrazy. Krátký dozvuk vyplňuje mezeru mezi nimi. U rychlých dávek je kratší, u brokovnic a odstřelovacích pušek delší.

Vlastní rána jde přes `js/shot-player.js`. Zvuk i odrazy hráče procházejí před hlavním ovládáním hlasitosti společným omezovačem špiček. Dozvuk ulice nebo místnosti určují okolní překážky a orientace posluchače. Ostatní hráči a policie používají první záběr přes prostorový přehrávač s útlumem, směrem, překážkami a dobou šíření. Jeho vstupní úroveň u nových nahrávek počítá se dvěma kanály.

## Základní pistole P12

P12 má vlastní mix se silnějším začátkem a kratším dozníváním. Obě varianty trvají 580 ms. Vzorem pro charakter výstřelu byl Glock z CS:GO. Všechny vrstvy pocházejí z následujících zdrojů.

- Nahrávky Still North Media `F_47`, `V_27`, `O_17` a `B_16` tvoří ostrý začátek, basy a odraz.
- Nový původní efekt z ChatGPT Sound dodává střední pásmo rány. [Zdroj ve FLAC](../local-assets/p12/p12-sound.flac) obsahuje dva půlsekundové úseky od 0,100 s a 3,092 s. Slouží pouze k přípravě mixu.
- Krátké střihy starších herních efektů ElevenLabs `p12_fire.mp3` a `p12_ready.mp3` doplňují úder a kovové cvaknutí. Všechny vrstvy jsou už v obou výsledných MP3.

## Obnovení nahrávek

Přesné názvy souborů, začátky obou střihů v milisekundách a nastavení jednotlivých mixů jsou v [mix-weapon-reports.py](../scripts/mix-weapon-reports.py). Skript potřebuje rozbalenou Prepared SFX Library, Python s NumPy a FFmpeg s libmp3lame. Výstupem je 36 souborů MP3 ve stereu při 48 kHz. Pro srovnání použij prázdnou cílovou složku. Skript existující soubory nepřepisuje. Volba `--only-p12` za cílovou složkou vytvoří pouze obě varianty P12.

```sh
"$HOME/.local/bin/atc-heavy" --status
"$HOME/.local/bin/atc-heavy" -- env OPENBLAS_NUM_THREADS=1 OMP_NUM_THREADS=1 VECLIB_MAXIMUM_THREADS=1 python3 scripts/mix-weapon-reports.py "/cesta/Prepared SFX Library" "/cesta/vystrely"
```

## Další zvuky

Zvuky manipulace a startu rakety používají dosavadní herní banku. Česká hlášení `anti_start`, `anti_plant`, `anti_police` a `anti_terror` vznikla přes ElevenLabs Multilingual v2, hlas Bill. `anti_ticket` a `anti_dream` vznikly přes ElevenLabs Sound Effects v3. Všechny soubory mají lokální přehrávání bez volání API za běhu hry. Skripty `scripts/gen-shot-audio.mjs` a `scripts/gen-sounds.mjs` popisují původ starších efektů ElevenLabs.
