# Among The City pro Windows x64

Spusť **AmongTheCity-Native.exe**. Při prvním spuštění se hra rozbalí do
`%LOCALAPPDATA%\AmongTheCity\NativeTest`. Počítej s volným místem alespoň
2 GB. Nepotřebuješ nainstalovaný prohlížeč, Node.js ani oprávnění správce.
Jde o nepodepsanou testovací verzi. Windows mohou zobrazit varování.

## Zkouška grafiky a výkonu

1. Připoj notebook k napájení. Po načtení počkej, až se objeví tráva a doprava.
2. Vlevo nahoře zkontroluj jméno vybraného adaptéru. Pokud vidíš Intel a v
   počítači máš i RTX, ulož snímek a přilož obsah souboru `start.log`.
3. První měření zkus na místě u hlavního nádraží. Stiskni **F8** a nech hru
   30 sekund běžet v popředí. **F9** pak zkopíruje výsledek do schránky.
   Pošli ho spolu s informací, zda jsi stál na místě nebo jel autem.
4. Nasedni přes **E**, stiskni **F** pro nastartování a zkus druhé měření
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
| F | Nastartovat nebo vypnout motor |
| C | Přepnout pohled |
| Pravé tlačítko a pohyb myší | Rozhlížení |
| Kolečko | Přiblížit a oddálit |
| F1 | Nápověda |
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

## Rozsah testu

Jde o volnou hru pro jednoho hráče s pevným startem v Pardubicích, v létě
přes den na předvolbě Vysoká. Každé spuštění začíná znovu. Mapa je součástí
EXE. Letecká vrstva využívá za běhu službu ČÚZK a potřebuje internet.
Bez přístupu k ní se mohou lišit povrchy. Hra používá nativní HUD, minimapu,
rychloměr, nápovědu a základní herní zvuk. Test nezahrnuje nabídky a panely
webové verze, účty, multiplayer, kampaň, cestování mezi mapami, rádio ani
DLSS. U vzdálených aut chybí pomocné portréty cestujících.

Pro odstranění hry po ukončení smaž stažené EXE a složku
`%LOCALAPPDATA%\AmongTheCity\NativeTest`. Nejprve si uschovej případné výsledky.
