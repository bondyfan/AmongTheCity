// Permanent collection ids follow the calendar in Prague. Never renumber them.
// Bits 0..10 keep their original garment and winter meanings, bit 11 stays
// reserved. The next two nibbles select the shirt and trousers independently.
export const MONTH_MASK = 0xfff;
export const TOP_MASK = 15 << 12;
export const LEG_MASK = 15 << 16;
export const MAX_OUTFITS = 20;
export const FREE_OUTFITS = 2;
export const salonCuts = Object.freeze({ quiff: 1, bob: 2 });
export const editions = [
  // Name, knit colour, print, denim/cargo/track cut, lower dye.
  ['Ledová dráha', 0x254967, 'peak', 32, 0x536880],
  ['Sametový večer', 0x8c2145, 'grid', 8, 0x372b41],
  ['První listy', 0x197466, 'arc', 16, 0x877458],
  ['Labské nábřeží', 0x304f91, 'tide', 8, 0xb4a581],
  ['Rozkvetlý park', 0xbc5369, 'arc', 32, 0x463960],
  ['Letní kino', 0xd77536, 'grid', 16, 0x394659],
  ['Zlatá hodina', 0xab591d, 'tide', 8, 0x46677b],
  ['Noční koupání', 0x193553, 'arc', 32, 0x216667],
  ['Zpět ve městě', 0x38503f, 'grid', 16, 0x735844],
  ['Podzimní hřeben', 0x933e2c, 'peak', 8, 0x353c44],
  ['Mlha nad řekou', 0x605965, 'tide', 16, 0x3b4146],
  ['Polární záře', 0x403976, 'peak', 32, 0x243b51],
].map(([name, color, print, cut, lower], index) => {
  const id = index + 1;
  const tee = { name: 'Triko · ' + name, color, print, slot: 0, bit: 1, edition: id };
  const legs = { name: ({8:'Džíny',16:'Kapsáče',32:'Tepláky'})[cut] + ' · ' + name,
    color: lower, slot: 1, bit: cut, edition: id };
  return { id, name, tee, legs, flag: 1 << index, worn: (id << 12) | (id << 16) };
});

let calendar;
export function monthEdition(now = Date.now()) {
  calendar ??= new Intl.DateTimeFormat('en', { month: 'numeric', timeZone: 'Europe/Prague' });
  return editions[Number(calendar.format(now)) - 1];
}

export const hasEdition = (closet, edition) => !!(closet.collections & edition.flag);
export const hasCut = (closet, cut) => !Object.hasOwn(salonCuts, cut) || !!(closet.salon & salonCuts[cut]);
export const topEdition = worn => editions[((worn & TOP_MASK) >>> 12) - 1];
export const legEdition = worn => editions[((worn & LEG_MASK) >>> 16) - 1];

export function outfitName(value) {
  return typeof value === 'string'
    ? Array.from(value.replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '').trim()).slice(0, 26).join('')
    : '';
}
