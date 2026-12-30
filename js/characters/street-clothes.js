import { mix32 } from './cast.js';
import { streetOutfit } from './hg-outfits.js';
import { seasonalClothes } from './hg-seasons.js';
import { hasFittedSurface } from './hg-summer.js';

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

// Four of the fitted shells also have a separate, raised shorts hem.
const raisedHem = new Set(['hg_kamila','hg_julie','hg_natalie','hg_adela']);
// Neckline, length, jersey, binding, bottoms, side panel.
const sports = [
  [13,7,0x3c847f,0x87b8b2,0x2d2c3c,0x4b495a],
  [14,7,0xf5ebdf,0xe5d6c3,0x84334e,0x9d465f],
  [14,8,0x353048,0xc0adcc,0x63567d,0x806e92],
  [13,8,0xbf494a,0xe77b69,0x26344a,0x3f5069],
  [13,7,0xeee4d6,0x4f6056,0x35564e,0x698579],
];

function tailored(rows, av, outfit, i) {
  const {meta} = av;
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
  if (i>=3 && hasFittedSurface(av.id) && meta.kind==='adult' && meta.sex==='f' && meta.ageYears>=18) {
    const [neck,length,jersey,binding,pants,panel] = sports[i-3];
    const kit = new Float32Array(cut);
    kit.set([neck,length,2,0],8);
    kit.set([...linear(jersey),1,...linear(binding),1,...linear(pants),0,...linear(panel),0],16);
    // Keep the original rows usable until the matching geometry is ready.
    cut.activewear = {url:av.activewearUrl,rows:kit,figure:av.hgFigure};
    if (length===8 && raisedHem.has(av.id)) {
      // Vary the team colours while retaining the two neckline options.
      if (av.id==='hg_julie') kit.set([...linear(0xf5ebdf),1,...linear(0xc98d78),1,...linear(0x84334e),0,...linear(0xa34b61),0],16);
      if (av.id==='hg_adela') kit.set([...linear(0x39817b),1,...linear(0x91c1b6),1,...linear(0x253945),0,...linear(0x48625e),0],16);
      // The fitted mesh has no jacket lining. Use the spare cut slot for
      // the matching simplified pattern at distance and during streaming.
      kit[11]=32;
      cut.activewear.hem=av.activewearUrl?.replace(/\.bin$/,'.shorts.bin');
    }
  }
  if (meta.kind==='adult' && meta.sex==='f') seasonalClothes(cut,av,outfit,i,linear);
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
    if (outfit) return variants[i] = tailored(rows, av, outfit, i);
    if (!i) return null;
    const cut = new Float32Array(rows);
    // A negative tee code keeps the cut and uses the existing fabric mask.
    cut[4] = -1;
    cut.set(colours[i], 16);
    variants[i] = cut;
  }
  return variants[i];
}
