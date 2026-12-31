# Původní webový spouštěč pro Windows

Stažení [nativní verze pro Windows](../native/README.md) je ve hře dočasně skryté. Stará veřejná adresa vede zpět na webovou hru. Tento adresář popisuje původní spouštěč pro uživatele, kteří ho už mají.

Spusť soubor na 64bitových Windows 10 nebo 11. Hra potřebuje internet a aktuální Google Chrome nebo Microsoft Edge. Spouštěč otevírá veřejnou verzi hry v samostatném okně a načítá i její aktualizace. Nevyžaduje instalaci ani práva správce.

## Grafická karta

Spouštěč předá při startu prohlížeče volbu [`--force-high-performance-gpu`](https://developer.chrome.com/docs/web-platform/webgpu/troubleshooting-tips). Samostatný profil umožní spustit hru s vlastní předvolbou, i když běžný prohlížeč právě používá integrovanou grafiku. O výsledku rozhoduje také systém, ovladač a dostupnost GPU. Na počítači s jedinou grafikou nemusí dojít ke změně výkonu.

Při hraní otevři Nastavení → Grafika. U desktopové verze je vidět aktivní API a údaj, který o grafice poskytl prohlížeč. Pro měření zapni „Zobrazit FPS, GPU a rozlišení“. Při porovnání použij stejnou scénu, rozlišení a kvalitu.

## Uložené pozice

Spouštěč ponechá běžný profil a nastavení prohlížeče beze změny. Profily hry jsou v `%LOCALAPPDATA%\AmongTheCity\Chrome` nebo `%LOCALAPPDATA%\AmongTheCity\Edge`. Místní pozice hosta se mezi profily automaticky nepřenášejí. K účtu se v novém profilu přihlas znovu. Při prvním spuštění má přednost Chrome, další spuštění zachovají používaný Edge, pokud je dostupný.

## Příprava EXE

Příkazy se spouštějí v tomto adresáři v POSIX shellu. Ikona pochází z `public/icons/city-512.png`. Program používá pouze standardní knihovnu Go. Nástroj go-winres připravuje ikony, manifest a verzi.

```sh
export GOTOOLCHAIN=go1.27.5
go run github.com/tc-hib/go-winres@v0.3.3 make --in winres.json --arch amd64
GOOS=windows GOARCH=amd64 CGO_ENABLED=0 go build -p=1 -trimpath -buildvcs=false -ldflags="-H=windowsgui -s -w" -o ../../public/downloads/AmongTheCity.exe .
```

Ruční kontrola v GitHub Actions „Windows launcher smoke test“ spouští přiložené EXE na Windows a kontroluje profil, adresu a předání přepínače. K ověření skutečného přepnutí je potřeba počítač se dvěma grafikami.
