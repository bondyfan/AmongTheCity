# Hudební kluby na české mapě

V Prostě Baru, ve Žlutém psu a v [DupleXu](DUPLEX.md) spustíš a ukončíš tanec klávesou **E** na parketu. Pohyb ho také ukončí. U pultu nabídne **E** džus. V DupleXu zůstává stejná klávesa i pro výtah.

## Jak přidat samostatný sál

V [plánu klubů](../js/clubs/plan.js) vytvoř podnik před deklarací `CLUBS` a přidej ho do tohoto pole. Skutečným příkladem je `DOG`. Následující příklad používá zkušební souřadnice, které je potřeba zaměřit v mapě.

```js
const HALL = createClub({
  label: 'Zkušební sál',
  x: 4201, z: -351, angle: .63,
  width: 11, length: 26, bpm: 111,
  palette: {
    left: [.1, .2, .3], right: [.8, .4, .1],
    beams: [0x21cfc3, 0xfea004, 0x732ea0],
  },
});
export const CLUBS = [BAR, DOG, HALL];
```

- `x, z` označují střed prahu ve světových metrech. `angle` je úhel v radiánech. Vektor dovnitř má složky `sin(angle), cos(angle)`. V místních souřadnicích vede `+v` k pódiu a `+u` podél průčelí. Ověř prostor pro sedmimetrový přístup z ulice.
- `width` je celá šířka, `length` délka. Výchozí sál má 9 × 23 m, minimum je 7,1 × 20,8 m. Uvnitř plánu už `p.width` označuje poloviční šířku. Podlaha je 46 cm nad terénem u dveří. Ověř sklon pozemku až za pódium.
- `bpm` určuje základní tempo animací. Výchozí hodnota je 124. Paleta je volitelná. Boční světla používají lineární RGB, tři barvy reflektorů jsou zapsané jako hexadecimální RGB. Zdroj zvuku se tím nemění.
- Když sál přebírá celý existující dům, přidej `footprint: {name, x, z}` s přesným názvem budovy a souřadnicemi **prvního vrcholu jejího obrysu**. Kontrola polohy s tolerancí pod 20 cm chrání jiné domy stejného názvu. U volné parcely údaj vynech. U sdíleného domu je třeba řešit otvor zvlášť, aby sousední obchody zůstaly přístupné.

Registr dodá značku na mapě, vstup s názvem, předsálí, bar, sezení, pódium, kolize a zvukové přechody. `layout` vymezuje prostor tance a obsluhy. `hallGuests` odvodí obsazení od volné plochy, maximálně 84 tanečníků v této šabloně. Středem vede průchozí trasa. Fronta stojí podél nájezdu a kopíruje jeho sklon.

## Jak zachovat vlastní podobu klubu

Prostě Bar má schody do sklepa a výřez v terénu. DupleX řeší patra, výtahy, terasy a různé hudební sály vlastním plánem. Podobná místa vyžadují vlastní geometrii a výšky. Pro hosty i světla použij stejné moduly jako v [plánu hostů DupleXu](../js/clubs/duplex/people.js) a [osvětlení jeho pater](../js/clubs/duplex/light.js).

- `guests.js` sestaví jednotlivce, páry a skupiny u baru. `peopleLive.js` řídí jejich příchod do scény, reakce na hráče, úroveň detailu, stíny a uvolnění zdrojů. `dance.js` řídí pohyb hostů.
- `detailRig.js` a `beams.js` sdílejí konstrukce, světelné kužely, polohu zdrojů a dopad světla. `hall-show.js` promítá stejné světlo na povrchy a oděvy. Maska postav tlumí odlesky. Upravuj jen místní kopie materiálů postav.
- `world.js` vybírá aktivní sál, předává hře kameru a obsluhuje akce. Mimo aktivní podnik vypíná hosty a světla. Přístupová trasa má vlastní vymezení pro trávu.

## Ověření

Nejdřív zkontroluj kapacitu příkazem `"$HOME/.local/bin/atc-heavy" --status`. Pokud je ochrana dostupná a je volno, spusť jeden úkol.

```sh
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=4096 --test --test-concurrency=1 tests/clubs*.test.mjs tests/duplex*.test.mjs tests/indoor-light.test.mjs tests/indoor-audio.test.mjs tests/grass*.test.mjs
```

Při odmítnutí ověření odlož. Ve hře pod stejnou ochranou projdi jedinou stránku od ulice přes práh na parket a zpět. Zkontroluj průchod kolem fronty, interakce, výšku podlahy, odlesky, pohyb párů a návrat kamery po tanci. Při odchodu ověř, že se hosté ze scény uvolnili. Zavři vlastní stránku, prohlížeč a server.
