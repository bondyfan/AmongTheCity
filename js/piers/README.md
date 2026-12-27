# Mola na české mapě

Zdrojem je sedm překrývajících se regionálních výřezů v `data/raw-osm/`.
Jejich rozsah nepokrývá celé Česko. © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), ODbL 1.0.

Převod spusť z kořene projektu. Vyžaduje Node a `uv`, které použije Python 3.12
a binární balíčky Shapely a NumPy ve verzích uvedených ve skriptu.
Před každým příkazem zkontroluj `"$HOME/.local/bin/atc-heavy" --status`.

```sh
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=4096 scripts/survey-piers.mjs
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=2048 --test --test-concurrency=1 tests/piers.test.mjs tests/piers-survey.mjs
```

Převod zapisuje do `public/data/regions/cz/piers/` a do `js/piers/path-cuts.js`.
Obě části musí pocházet ze stejné verze mapy. Index odkazuje na jeden soubor
pro každé molo i přes hranici dlaždic. Tabulku zkrácení cest čte také pracovní
vlákno, které vytváří povrch pěšiny. Trasy a identifikátory původní mapy zůstávají beze změny.

Sousední a překrývající se části jednoho přístaviště mají společnou palubu.
Pole `ids` zachovává původní identifikátory OSM. Při chybějících značkách se
šířka a povrch odvozují z typu a velikosti mola. Převod vynechá například
samostatné pontony, ke kterým z vyznačeného břehu nelze vést krátký nástup.

Pro místní herní zkoušku nastav `CAPTURE_DIR` na vlastní výstupní adresář
a případně `PLAYWRIGHT_MODULE` na absolutní cestu k modulu Playwright Core.
Spusť `"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=2048 tests/piers-browser.mjs`.
Zkouška používá jednu stránku, ověřuje aktivní zařízení WebGPU a vede hráče
z pardubického břehu na molo [w1065844123](https://www.openstreetmap.org/way/1065844123).
