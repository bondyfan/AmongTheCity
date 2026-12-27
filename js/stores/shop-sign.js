// Worker-safe. A name belongs to the premises, a trade describes the window.
// The cache key must carry both: only label, sign and trim cross the mesh codec.
import { district, OLD, ESTATE, styleSeed } from '../czech-districts.js';
import { chainOfName, standalone } from './chains.js';
import { ownFront } from './alza/branch.js';

const trades = new Map();
function trade(tags, title, symbol) {
  for (const tag of tags.split(' ')) trades.set(tag, [title, symbol]);
}
trade('bakery', 'Pekařství', 'wheat');
trade('confectionery pastry', 'Cukrárna', 'cake');
trade('butcher', 'Řeznictví', 'knife');
trade('convenience supermarket grocery hypermarket', 'Potraviny', 'basket');
trade('deli', 'Lahůdky', 'basket');
trade('greengrocer', 'Ovoce a zelenina', 'fruit');
trade('wine', 'Vinotéka', 'wine');
trade('beverages alcohol', 'Nápoje', 'wine');
trade('cafe coffee', 'Káva', 'cup');
trade('restaurant', 'Restaurace', 'dining');
trade('fast_food food_court', 'Občerstvení', 'dining');
trade('pub', 'Hostinec', 'mug');
trade('bar', 'Bar', 'wine');
trade('ice_cream', 'Zmrzlina', 'cone');
trade('pharmacy', 'Lékárna', 'cross');
trade('chemist', 'Drogerie', 'drop');
trade('optician', 'Optika', 'eyes');
trade('florist', 'Květiny', 'flower');
trade('books', 'Knihkupectví', 'book');
trade('stationery', 'Papírnictví', 'book');
trade('tobacco newsagent', 'Trafika', 'news');
trade('hairdresser barber', 'Kadeřnictví', 'cut');
trade('beauty cosmetics', 'Kosmetika', 'drop');
trade('clothes fashion boutique', 'Oděvy', 'hanger');
trade('second_hand', 'Second hand', 'hanger');
trade('shoes', 'Obuv', 'shoe');
trade('jewelry', 'Klenoty', 'gem');
trade('gift', 'Dárky', 'gift');
trade('bicycle', 'Jízdní kola', 'bike');
trade('electronics', 'Elektronika', 'bolt');
trade('mobile_phone', 'Mobilní telefony', 'phone');
trade('hardware', 'Železářství', 'tools');
trade('furniture', 'Nábytek', 'chair');
trade('pet', 'Chovatelské potřeby', 'paw');
trade('photo', 'Foto', 'camera');
trade('department_store', 'Obchodní dům', 'bag');
trade('mall', 'Nákupní centrum', 'bag');
trade('kiosk', 'Kiosek', 'bag');

// Exact matches only. A garment rack alone is never evidence of a chain.
const brands = new Map([
  ['h&m', ['hm', 0xfffcf6, 0xcb1029]], ['c&a', ['ca', 0x142d50, 0xfffdf5]],
  ['kik', ['kik', 0xbf152c, 0xffffff]], ['pepco', ['pepco', 0x073a79, 0xffffff]],
  ['new yorker', ['ny', 0x1b1b1d, 0xfdfbf5]], ['sinsay', ['sinsay', 0x171719, 0xffffff]],
  ['takko fashion', ['takko', 0x242323, 0xffce36]], ['zara', ['zara', 0xfffdf7, 0x141415]],
  ['baťa', ['bata', 0xfdfbf8, 0xd61528]], ['dr. max', ['max', 0x006f42, 0xffffff]],
  ['dr.max', ['max', 0x006f42, 0xffffff]], ['benu', ['benu', 0x006657, 0xffffff]],
  ['rossmann', ['rossmann', 0xa60823, 0xffffff]], ['dm', ['dm', 0xffffff, 0x173769]],
  ['dm drogerie markt', ['dm', 0xffffff, 0x173769]],
  ['knihy dobrovský', ['dobrovsky', 0x17314c, 0xffffff]],
  ['žabka', ['zabka', 0x157349, 0xfffcf1]], ['żabka', ['zabka', 0x157349, 0xfffcf1]],
]);

const enamel = [
  [0x193b38, 0xffefd1], [0x652636, 0xfff0d7], [0x243447, 0xfff4da],
  [0x473126, 0xffe6bc], [0x252928, 0xfff1d0], [0x303d5c, 0xfff3e5],
];
const acrylic = [
  [0x176344, 0xfffbe0], [0x963637, 0xfff8ec], [0x143e66, 0xffffff],
  [0xffe6b7, 0x502619], [0x26282a, 0xfffaf2], [0xf8f2e9, 0x343451],
];
const family = {
  cross:0, basket:0, fruit:0, flower:0, knife:1, wine:1, cut:1, cake:1,
  bolt:2, eyes:2, phone:2, drop:2, cup:3, wheat:3, dining:3, mug:3,
  hanger:4, gem:4, shoe:4, book:5, news:5,
};
const nonRetail = /^(?:no|vacant|disused|closed|abandoned|construction|office|school|bank|post_office|kindergarten|library|townhall|hotel|hostel|guest_house|museum|college|university|hospital|clinic|doctors|parking|parking_space|place_of_worship|theatre|cinema|attraction|car)$/;

export function shopIdentity(f, use, legacy) {
  if (f.y > .5 || nonRetail.test(f.u)) return null;
  const source = f._shopName===undefined ? f.n : f._shopName;
  const name = (source || '').normalize('NFC').replace(/&amp;/gi,'&').replace(/\s+/gu,' ').trim();
  const key = name.toLowerCase();
  const match = chainOfName(name);
  const chain = match && (key===match.label.toLowerCase() ||
    (match.kind==='fast' ? /^(fast_food|restaurant)$/ : /^(supermarket|hypermarket|convenience|wholesale)$/).test(f.u))
    ? match : null;
  // The special models have their own fitted entrance, signage and tills.
  if (legacy?.use==='mall') return legacy;
  if (ownFront(f)) return {label:'ALZA.CZ',sign:0x00539f,trim:0xffffff,
    shop:{style:'brand',historic:false,symbol:'bolt',logo:'alza',title:'Alza.cz',lit:true,seed:styleSeed(f)>>>0}};
  if (chain && !f._shopName && (chain.kind === 'showroom' || standalone(f,chain) ||
      (!f.u && legacy?.use===use && f.t==='commercial'))) return legacy;
  const seed = styleSeed(f) >>> 0;
  const historic = district(f) === OLD && !f._nova;
  const style = historic ? 'gilt' : district(f) === ESTATE ? 'stripe' : ['rail','stripe','plain'][seed % 3];
  const [category, symbol] = trades.get(f.u || f.t) ?? ['', ['rosette','bag','facet'][seed % 3]];
  const title = /^(?:obchod|prodejna|shop|yes|noname|bez názvu)$/i.test(name) ? category : name || category;
  const tone = family[symbol] ?? (seed >>> 3) % 6;
  const [paper, ink] = (historic ? enamel : acrylic)[tone];
  const [logo, sign, trim] = brands.get(key) ?? [chain?.id || '', chain?.sign.bg ?? paper, chain?.sign.fg ?? ink];
  // Preserve the plain metadata used by gameplay. Only the artwork goes on the wall.
  const label = legacy?.use && chain ? legacy.label : title.toUpperCase() || legacy?.label || 'OBCHOD';
  const lit = !!logo || symbol === 'cross' || (!historic && /^(bar|fast_food|supermarket)$/.test(f.u));
  return { label, sign, trim, shop: { style: logo ? 'brand' : style, historic, symbol, logo, title, lit, seed } };
}

export function shopMark({shop,sign,trim}, blade = false) {
  // Reuse a single die for projecting signs of the same craft. No per-address
  // ID or position goes into the atlas, even for independently seeded trim.
  const {style,symbol,logo,title,lit} = shop;
  const data = [blade,style,logo ? '' : symbol,logo,blade && !logo ? '' : title,sign,trim];
  return {label: (lit ? '@light/' : '@paint/') + JSON.stringify(data), sign, trim};
}
