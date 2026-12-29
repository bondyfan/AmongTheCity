import { mix32 } from './cast.js';
import { streetOutfit } from './hg-outfits.js';

// Indices are shared with street-fabric.js. Keep the two existing matrices:
// measurements, style, cut, footwear, then four fabric colours.
const tops = ['plain','loose','hoodie','open','vest','work','track','bomber','tunic','suit','dress','flare','highlow'];
const bottoms = ['plain','wide','jogger','cargo','relaxed','skirt','flounce'];
const prints = ['plain','breton','check','quilt','summit','window','chevron','flowers'];
const finishes = ['solid','denim','floral'];
const shoes = ['leather','sneaker','runner'];

function linear(value) {
  return [16,8,0].map(shift => Math.pow(((value >> shift) & 255) / 255, 2.2));
}
function luma(value) {
  const [r,g,b] = linear(value);
  return .28*r + .57*g + .15*b;
}

// Analogous colourways for repeated faces. Preserve the value contrast between
// the coat, print and shirt, and keep denim blue across the collection.
function tint(value, i) {
  const [r,g,b] = linear(value);
  switch (i) {
    case 1: return [r*.68+b*.16,g*.91+r*.11,b*.77+g*.13];
    case 2: return [r*.91+g*.07,g*.85,b*.79+r*.03];
    case 3: return [r*.7+b*.2,g*.77,b*.67+r*.17];
    case 4: return [b*.61+r*.26,g*.69+b*.2,r*.57+b*.31];
    case 5: return [g*.46+r*.42,r*.27+g*.49,b*.68+g*.14];
    case 6: return [r*.74+g*.23,g*.84+b*.08,b*.59+g*.25];
    case 7: return [b*.33+r*.34,g*.52+r*.11,r*.28+g*.19+b*.22];
    default: return [r,g,b];
  }
}

function tailored(rows, meta, outfit, i) {
  const {top, bottom, motif, finish, inner, shell, trim, lower, ink} = outfit;
  const cut = new Float32Array(rows);
  cut[4] = -2;
  cut[5] = prints.indexOf(motif);
  cut.set([tops.indexOf(top), bottoms.indexOf(bottom), shoes.indexOf(outfit.shoes), inner], 8);
  const sole = outfit.shoes === 'leather' ? [0x342622,0x231f20,0x693e2d] :
    [0xede8da,0x333a43,0x61463e,0xb7b5af,0x384554];
  cut.set(linear(sole[i % sole.length]), 12);
  if (outfit.source === 'Stock_Exchange') cut[15] = 25; // narrow tie on the men's shirt
  cut.set([...tint(shell,i),luma(meta.top)],16);
  cut.set([...tint(trim,i),luma(meta.bottom)],20);
  const leg = finish === 'denim' ? linear(lower).map(v => v * (1 - .09*i)) : tint(lower,i);
  cut.set([...leg,finishes.indexOf(finish)],24);
  cut.set([...linear(ink),inner ? 1 : 0],28);
  return cut;
}

// Linear colours relative to the source fabric's brightness. Slot zero is the
// original outfit. A shared mesh and texture can serve all of these walkers.
const colours = [
  null, [1.50, .26, .21], [.38, .92, .57], [.36, .65, 1.38],
  [1.46, 1.23, .95], [.35, .39, .46], [.93, .46, .83], [1.52, .87, .31],
];
const cuts = new WeakMap();

export function streetClothes(av, look) {
  const rows = av.material?.userData?.garment;
  if (!look.street || !av.meta?.hg || !rows || look.worn || look.uid != null ||
      look.role || look.crowd || look.seed == null) return null;
  const i = mix32(look.seed, 0x73686972) % colours.length;
  let variants = cuts.get(rows);
  if (!variants) cuts.set(rows, variants = []);
  if (!variants[i]) {
    const outfit = streetOutfit(av.id);
    if (outfit) return variants[i] = tailored(rows, av.meta, outfit, i);
    if (!i) return null;
    const cut = new Float32Array(rows);
    // A negative tee code keeps the cut and uses the existing fabric mask.
    cut[4] = -1;
    cut.set(colours[i], 16);
    variants[i] = cut;
  }
  return variants[i];
}
