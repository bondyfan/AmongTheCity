# DupleX Praha ve hře

Na mapě Prahy hledej značku klubu „DupleX Praha“ u Václavského náměstí 21,
poblíž křižovatky s Jindřišskou. Vejdi mezi sloupky a u jednoho ze dvou
výtahů stiskni E. Z 6. patra se stejnou klávesou vrátíš na ulici. Na
parketu E zapne nebo vypne tanec, u baru nabídne džus. Pohyb tanec ukončí.

[Společné funkce klubů a postup přidání dalšího sálu](CLUBS.md)

## Podklady a hranice rekonstrukce

- V [plánu provozovatele](https://www.duplex.cz/map/) jsou tři sály.
  V [podrobnějším rozkresu pro silvestrovskou akci](https://www.duplex.cz/new-years-eve/)
  je i otevřená galerie nad EDM sálem. Herní verze zpřístupňuje všechny
  tři sály současně bez kontroly vstupenek a otevírací doby.
- [Přes bariéry](https://www.presbariery.cz/cz/urady/item/13655-restaurace-a-klub-duplex)
  dokumentuje uliční vstup, dvojici výtahů do 6. patra, jejich rozměry a
  točité schodiště. Popis spodní restaurace odpovídá staršímu uspořádání.
  Pro dnešní sály mají přednost plánky klubu. Pohled na parket, sloupy,
  nábytek, vstupní poutač a lasery vychází z [fotografií VIP stolů](https://www.duplex.cz/vip-reservation/)
  a [galerie](https://www.duplex.cz/gallery/). Prosklenou nástavbu a zrcadlové
  koule nad parketem ukazují také [fotky Prague City Tourism](https://prague.eu/cs/objevujte/duplex-dine-dance/).
  Fotky se ve hře nepoužívají.
- Vstup je v pravém poli průčelí budovy Desirred. Kotvu určuje bod
  Duplex a hrana domu v české dlaždici `-20_-2`. Při načtení se v půdorysu
  vyřízne prostor výtahů a sníží se generovaná část pod samostatným modelem
  klubu. Obrys bloku za klubem a dvůr zůstávají zachované.
- Rozměry sálů, natočení vybavení, výšky a přesné trasy mezi patry jsou
  odhad podle půdorysu a perspektivních plánků. Výšky podlah nad vstupem
  jsou 19,6 m, 23,8 m, 28 m a 32 m. Šatnu a hygienické zázemí zastupují
  pult a uzavřené prostory. Výhled se vykresluje z živé mapy Prahy.
- Hudba je původní procedurální doprovod ve třech tempech. Počet lidí
  a vzhled světelné show jsou herní volby. Návštěvníci používají společné
  animace, stíny a osvětlení klubů.

## Kontrola změn

Rozměry, kolize a podpěry schodů jsou v [plánu](../js/clubs/duplex/plan.js).
Při změně značky nebo průčelí zkontroluj také vazbu na `clubFootprint`.
[Test](../tests/duplex.test.mjs) používá skutečnou českou dlaždici, terén,
ovladač chůze a obě kabiny. Při kontrole na Macu nejprve ověř kapacitu
přes `"$HOME/.local/bin/atc-heavy" --status`. Pokud je volno, spusť

```sh
"$HOME/.local/bin/atc-heavy" -- node --max-old-space-size=4096 --test --test-concurrency=1 tests/duplex.test.mjs tests/clubs.test.mjs tests/indoor-light.test.mjs
```
