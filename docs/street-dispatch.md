# Provoz a výjezdy v ulicích

## Tempo řidičů

`js/traffic-drivers.js` odvozuje tempo a trpělivost z náhodného čísla konkrétní jízdy.
Při rozjezdu rozhoduje hustota zástavby v místě, kde cesta začíná.
Bez údajů o budovách se používá stejná hranice města jako u výchozích rychlostí.
Na městské padesátce si většina řidičů osobních aut volí 45–53 km/h.
Běžné rozpětí je 39–60 km/h. Skutečnou rychlost dál omezují auta před nimi,
zatáčky, přechody a řízení křižovatek.

U neřízené křižovatky počítá plán jízdy až s jednou sekundou na kontrolu
provozu. Čerstvě zobrazené auto začíná na začátku simulačního kroku,
aby za jeden snímek neujelo stejný úsek dvakrát. Když auto po skončení
trasy odjíždí ze záběru, zůstává po dobu šesti sekund připravené pro
ohlédnutí hráče. V sólu může po opuštění dosahu viditelnosti zmizet dřív.

Od 22 do 5 hodin může nejrychlejších 6 % těchto řidičů zkusit 70–95 km/h.
Potřebují řídký provoz a volný průjezdný úsek s padesátkou, dlouhý alespoň
100 m, široký aspoň 6,5 m a bez semaforu na konci. Před křižovatkou
zpomalují. Procento vyjadřuje podíl řidičů, kteří se o to mohou pokusit.

Netrpělivý řidič může zatroubit, pokud ho několik sekund zdržuje stejné
pomalejší auto. Kolona na červené i auta čekající za policejní kontrolou
zůstávají zticha. Klaksony sdílejí limit četnosti se zbytkem provozu.

## Sanitka a hlídka

`js/street-dispatch.js` počítá sekundy klidné hry. První příležitost nastane
za 75–180 s. Po skončení výjezdu je dalších 150–330 s klid. V sólu se
zapnutou policií připadá na honičku 36 % příležitostí. Zbytek připadá na
sanitku. Bez vhodné trasy může příležitost propadnout. Silnice pro zásah
se hledá ve stávající síti, okolní provoz reaguje na majáky.

- `js/ambulance-run.js` plánuje průjezd kolem posluchače směrem k nemocnici.
  Skutečná záchrana má přednost. `js/ambulance-siren.js` mění výšku
  dvojtónu podle přibližování a vzdalování vozu, tlumí výšky a přidává odraz.
- `js/ambient-pursuit.js` vybírá jedoucí civilní auto. Při 48 % hodů
  řidič zastavuje po výzvě, při 20 % ujíždí dál a při 32 % může hlídka
  zkusit zásah pneumatiky. Při překážce nebo v blízkosti hráče v dráze
  výstřelu se nestřílí. Při úspěšném zastavení vystoupí dva policisté.
  Skutečné pátrání po hráči má přednost.
- V multiplayeru se místní výjezdy nespouštějí. Všichni hráči tak mohou
  dál sdílet stejná vozidla. Tiché vysílačky se vážou na přítomné hlídky
  a na nastavení hlasů každého posluchače.

## Vysílačky

`js/police-radio/street.js` načítá krátké suché věty ze složky
`public/assets/sounds/patrol/`. Každý název odpovídá klíči v
`js/police-radio/clips.js`. Zdrojem je stávající `police-radio.mp3`.
Výřezy začínají na první hodnotě a trvají po dobu druhé hodnoty v ms.
Jsou uložené v mono při 24 kHz a 56 kb/s. Efekt vysílačky přidává
`transmitRecording` při přehrávání. Zvuk prochází přes venkovní zvukovou
sběrnici a hráč ho slyší nejvýše do 36 m.

## Ověření

Testy v `tests/traffic-drivers.test.mjs`, `tests/ambulance.test.mjs`,
`tests/ambulance-siren.test.mjs`, `tests/ambient-pursuit.test.mjs` a
`tests/street-dispatch.test.mjs` pokrývají i vzácné varianty s řízenými hody.
`tests/street-dispatch-browser.mjs` používá jednu lokální stránku ve WebGPU
na Palackého třídě. V testu je zkrácené čekání na výjezdy a vynucený pokus
o zásah kola. Průjezdnost, poloha aut a výsledek pokusu závisejí na provozu.
Pro vysílačku test nastaví posluchače nejdříve 8 m od hlídky a poté mimo doslech.
