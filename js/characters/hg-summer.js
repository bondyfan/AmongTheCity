// The pattern slot (row[6]) is shared with the winter collar profile.
// Use it only after making the winter copy. No new per-person GPU storage.
const washes = [0x34506f,0x729abe,0x252e43,0x99b7cd,0x485d88];
const tops = [
  [0xf6ebd9,0x203f60], [0xb53541,0xf6e6c6], [0x297967,0xffdb94],
  [0x23233a,0xd398a0], [0x895577,0xf3d4c7], [0xe88039,0xfbefe0],
];
// Fitted summer sets, ordered by wearer to avoid matching tops in a group.
// Variant, fabric palette and denim wash. Slot six keeps the original jersey.
const outfits = {
  hg_kamila:[1,1,1], hg_adela:[2,0,2], hg_julie:[3,2,3], hg_natalie:[4,3,0],
  hg_vera:[3,1,4], hg_dana:[4,0,2], hg_dorota:[2,4,0],
  hg_irena:[1,5,4], hg_jitka:[2,2,3], hg_blanka:[4,4,1],
};

export function hasFittedSurface(id) {
  return Object.hasOwn(outfits,id);
}

export function fittedSummer(kit,id,slot,linear) {
  if (slot===4 || slot===6) return;
  const [cut,palette,wash]=outfits[id];
  const shift=slot===3 ? 1 : slot===7 ? 2 : 0;
  // 51 through 54: ribbed tank, crossover, Breton and asymmetric top.
  kit[6]=51+(cut-1+shift)%4;
  const [main,trim]=tops[(palette+shift)%tops.length];
  kit.set(linear(main),16);
  kit.set(linear(trim),20);
  if (kit[9]===8) {
    kit.set(linear(washes[wash]),24);
    kit[27]=3+wash%3;
  }
}

export function summerPattern(row,id,source,slot,seed,linear) {
  if (source==='Dress') {
    // At least one slot for each new pattern on each of the dress rigs.
    // 41 wrap, 42 tiers, 43 pleats, 44 shirt dress.
    row[6]=[0,0,42,41,43,44,0,43][slot];
    // The first bank only includes Tara's shins to 45 cm above ground.
    // The other four dresses include the upper legs. Reserve bottom 9
    // for the long hem on this one-piece mesh, including distant LODs.
    if (row[6] && id==='hg_tara') row[9]=9;
  } else if (source==='Springtime') {
    // 45 sunray pleats, 46 contrasting deep flounce.
    row[6]=[0,46,45,0,46,0,45,0][slot];
  } else if ((source==='BBQ_Barbara'||source==='Office_Excursion') && slot!==3) {
    // 47 cut-off, 48 turn-up, 49 longer Bermuda shorts.
    const variant=[0,1,0,0,1,2,0,0][slot];
    row[6]=47+variant;
    row[27]=3+variant;
    row.set(linear(washes[(seed>>>4)%washes.length]),24);
  }
}
