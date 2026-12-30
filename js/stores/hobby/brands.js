// Shared by building classification and the chunk worker. Never match fragments
// like "mobiliář", Hobby Bike, the bistro at OBI or a separate furniture hall.
const chain = (id, re, label, bg, fg, accent, hF = 8.6) => ({
  id, re, label, kind: 'hobby', minA: 450, maxA: 40000, hours: [7, 21],
  arch: { style: 'box', hF, glassF: .38, glassS: 0, wall: 0xe7e7e2, base: 0x606974,
    band: bg, bandH: 1.65, frame: 0x303b46, roof: 0x92989c, canopy: accent,
    portal: bg, door: 'centre', doorW: 4.2 },
  sign: { bg, fg, rule: accent },
});

export const HOBBY_CHAINS = [
  chain('unihobby', /^uni[ -]?hobby$/i, 'UNI HOBBY', 0x074b89, 0xffe230, 0xffce21),
  chain('baumax', /^bau[ -]?max$/i, 'bauMax', 0x004289, 0xffffff, 0xe82430, 8),
  chain('hornbach', /^hornbach$/i, 'HORNBACH', 0xff7910, 0x222029, 0x902557, 9.4),
  chain('obi', /^obi$/i, 'OBI', 0xf66b13, 0xffffff, 0x36393f),
  chain('bauhaus', /^bauhaus$/i, 'BAUHAUS', 0xc9222c, 0xffffff, 0x80121a, 9.4),
  chain('mountfield', /^mountfield$/i, 'Mountfield', 0xbe171d, 0xffffff, 0x076344, 7.2),
  chain('hecht', /^hecht(?: - specialista na zahradu)?$/i, 'HECHT', 0xcf2432, 0xffffff, 0x222629, 7.2),
  chain('hausspezi', /^haus ?spezi$/i, 'Haus Spezi', 0x134e3a, 0xffffff, 0xf6c02e, 7.8),
  chain('brico', /^brico$/i, 'Brico', 0xe52e32, 0xffe02c, 0xffdb14),
  chain('hubo', /^hubo$/i, 'HUBO', 0x154892, 0xffc333, 0xffc333),
  chain('gamma', /^gamma$/i, 'GAMMA', 0x143972, 0xffffff, 0x2da2c7),
  chain('planit', /^plan-it$/i, 'Plan-IT', 0x203031, 0xffffff, 0x98c336),
  chain('bricolage', /^mr\.?\s?bricolage$/i, 'Mr.Bricolage', 0xcd252b, 0xffffff, 0xf6a51a),
];

export const LOCAL_HOBBY = { ...chain('diy', /^(?:hobby ?market)$/i, 'HOBBY MARKET',
  0x175357, 0xffffff, 0xf6af31, 7.6), minA: 900 };

export const diyTrade = u => u === 'doityourself' || u === 'hardware';
export const furnitureStore = f => f.u === 'furniture' || /^(?:(?:asko|sconto|jysk|ikea|möbelix|xxxlutz)\b|(?:baumax )?nábytek)/i.test(f.n);

export function hobbyTrade(f, chain) {
  if (furnitureStore(f) || f.sealed || f._tenantOnly ||
    /^(roof|garage|shed|construction|mall|school|hospital|apartments|residential|dormitory|terrace|panel|house|detached|semidetached_house|bungalow|cabin|allotment_house)$/.test(f.t)) return false;
  if (chain.id === 'diy') {
    // A hardware tag alone can mean a factory, a municipal depot or a
    // specialist repair service. Only promote independent retail halls.
    if (/^(?:technické služby|coop\b|sklad\b)/i.test(f.n)) return false;
    if (f.u === 'hardware') return /(?:hobby|železářství|nářadí|tools)/i.test(f.n);
    if (f.u === 'doityourself') return /^(?:retail|commercial|civic|shop|yes)$/.test(f.t ?? 'yes');
  }
  if (diyTrade(f.u)) return true;
  if (chain.id === 'mountfield' && f.u === 'groundskeeping') return true;
  return !f.u && /^(yes|retail|commercial|shop|civic)$/.test(f.t ?? 'yes');
}
