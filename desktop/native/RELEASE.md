# Vydání instalátoru pro Windows

Instalátor je dočasně skrytý. Pro interní zkoušky použij artefakt z workflow a ponech vydání jako koncept. Kroky 3–5 patří až ke schválenému vydání. Nabídku stažení ve hře je pak potřeba obnovit samostatně.

1. V repozitáři AmongTheCity označ ověřený commit novým tagem ve tvaru `native-test-RRRRMMDD-rN` a odešli tag na GitHub. Číslo sestavení určuje pořadí běhů workflow `Native Windows game`. Nové vydání potřebuje nový tag a vyšší číslo sestavení.
2. Workflow vyzkouší místní instalaci, hru v nativním WebGPU, uložení a odinstalaci. Zkontroluj snímky v artefaktu a kontrolní součty v konceptu vydání. Windows runner používá softwarový adaptér WARP. Výkon RTX ověř na počítači s příslušnou kartou.
3. Publikuj celý ověřený koncept se soubory `AmongTheCity-Native.exe`, `City.zip`, `SHA256.txt` a `windows-release.json`. Instalátor stahuje data podle svého tagu. Staré verze ponech dostupné i pro dříve stažené instalátory.
4. V kořeni repozitáře spusť `node scripts/update-windows-release.mjs "$TAG"` s právě publikovaným tagem. Skript ověří velikosti a SHA-256 obou souborů proti GitHubu a připraví změnu v `public/windows-release.json`. Po vydání manifestu přes main se nainstalované hry o aktualizaci dozvědí při příštím spuštění.
5. Jakmile Pages vrací nové číslo sestavení, spusť `gh workflow run native-update.yml --ref main`. Na čistém Windows se ověří stejná verze, nabídka pro starší verzi, její odmítnutí i přijetí a instalace se stažením dat z internetu. Test používá dočasný profil na runneru.

Při opravě chybného vydání vydej opravený kód jako novou verzi. Samotné vrácení staršího manifestu hráčům s vyšší verzí opravu nenabídne.
