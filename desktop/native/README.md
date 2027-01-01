# Among The City pro Windows x64

Spusť **AmongTheCity-Native.exe**. Instalační program si sám stáhne ověřený balíček dat. Stačí ti jeden soubor a běžný uživatelský účet. Pokud chceš instalovat bez připojení, dej vedle instalátoru také **City.zip** ze stejného vydání. Archiv nerozbaluj.

Hru pak otevírej ze Startu nebo zástupcem na ploše. Spouští se přímo z nainstalovaných souborů a má vlastní okno. Na začátku krátce zkontroluje dostupnost nové verze. Aktualizaci můžeš přijmout nebo odložit. Při výpadku sítě se spustí stávající verze.

Toto je nepodepsaná testovací verze pro Windows 10 a 11 s Direct3D 12. Windows může před instalací zobrazit varování. Před instalací počítej s volným místem alespoň 2 GB.

## Jak začít

- **Hrát zdarma** otevře výběr postavy. K dispozici je 120 postav Human Generator, úpravy obličeje a původní modely.
- Postup se ukládá v kontrolních bodech stejně jako na webu. Ukončením hry nevzniká nová uložená pozice. Při dalším spuštění vyber svoji postavu a pokračování. Uložené hry hosta má každé zařízení vlastní.
- **Multiplayer** vyžaduje internet a herní účet. Přihlášení potvrď ve výchozím prohlížeči na stejném PC. Po potvrzení se účet přesune do hry, kde přihlášení platí do jejího ukončení. Na webu bude potřeba se znovu přihlásit. Prohlížeč můžeš po dokončení zavřít.
- **Nastavení** otevřeš přes F2. Nabídka čte nastavení webové hry. Pro vykreslování hry používá Windows verze výhradně nativní WebGPU.

## Zkouška grafiky a výkonu

1. Připoj notebook k napájení. Po načtení počkej, až se objeví tráva a doprava.
2. Vlevo nahoře zkontroluj jméno vybraného adaptéru. Pokud vidíš Intel a v
   počítači máš i RTX, ulož snímek a přilož obsah souboru `start.log`.
3. První měření zkus na místě u hlavního nádraží. Stiskni **F8** a nech hru
   30 sekund běžet v popředí. **F9** pak zkopíruje výsledek do schránky.
   Pošli ho spolu s informací, zda jsi stál na místě nebo jel autem.
4. Nasedni přes **E**, podrž **F** pro nastartování a zkus druhé měření
   za jízdy. Při porovnání s webem zachovej stejné rozlišení i kvalitu.

Výsledek posledního dokončeného měření je v souboru
`%LOCALAPPDATA%\AmongTheCity\NativeTest\FPS.txt`. Ve stejné složce je
`start.log` s výběrem adaptéru a případnou chybou. Oba soubory zůstávají
v počítači. Hra je nikam neodesílá. Před sdílením logu zkontroluj případné
místní cesty. Další spuštění nahradí předchozí log.

| Klávesa | Funkce |
| --- | --- |
| W A S D | Pohyb a řízení |
| E | Nastoupit, vystoupit nebo použít blízký objekt |
| F | Přepnout světla |
| Podržet F při stání | Nastartovat nebo vypnout motor |
| Podržet U u stojanu | Doplnit palivo nebo nabít auto |
| C | Přepnout pohled |
| Pravé tlačítko a pohyb myší | Rozhlížení |
| Kolečko | Přiblížit a oddálit |
| F1 | Nápověda |
| F2 | Nastavení |
| M / P | Mapa / telefon |
| F6 | Přepnout mezi 1280 × 720 a 1920 × 1080 mimo měření |
| F8 / F9 | Začít nové měření / kopírovat výsledek |
| F10 | Zvuk |
| F11 | Celá obrazovka |
| Esc | Pauza a pokračování |
| Alt + F4 | Ukončení |

Nápovědu i pauzu zavřeš přes Esc nebo kliknutím mimo panel.
Pauza nebo ztráta zaměření okna přeruší měření. Na konci se uvádí počet
snímků zobrazených za sekundu a přepočet 99. percentilu doby snímku na FPS
(1% low). Do výsledku vstupují i pomalé snímky. Nezapočítává se načítací
obrazovka ani opakované vykreslování pauzy. Naměřené FPS zahrnují také čas potřebný
na přenos hotových snímků z grafické karty do okna hry.

## Soubory a rozsah verze

Postava, lokální kontrolní body a nastavení jsou ve složce `%LOCALAPPDATA%\AmongTheCity\NativeTest` v souboru `profile.json`. Ten nikomu neposílej. Hru odinstaluješ přes Nastavení Windows v části Aplikace. Uložené hry zůstávají na disku.

Nativní hra používá stejný svět, postavy, pravidla, ukládání a servery jako web. Nabídku zobrazuje přímo v okně hry. V hlavním menu je místo videa záběr z Třídy Míru. Některé obrazovky a videa se mohou od webu lišit. Základní data Pardubic jsou součástí instalace. Vzdálenější části české mapy se při prvním načtení stáhnou z webu a zůstanou v místní mezipaměti. Ortofoto ČÚZK vyžaduje připojení. Přechody mezi zahraničními mapami, plná podpora rádia a DLSS zatím nejsou součástí této verze.
