// One rest-pose shape per HG identity. A seed, costume or LOD switch must
// never change a person's build. The ratios use Kamila's hip height as a unit.
import { mix32, strHash } from './cast.js';
import { streetOutfit } from './hg-outfits.js';

function ramp(lo, hi, x) {
  const u = Math.max(0, Math.min(1, (x-lo)/(hi-lo)));
  return u*u*(3-2*u);
}

function bell(x) { return Math.exp(-x*x); }

export function hgFigure(meta, hipY) {
  if (!meta?.hg || meta.kind !== 'adult' || meta.sex !== 'f' || !Number.isFinite(hipY) || hipY<=0) return null;
  const age = meta.ageYears;
  // The original cast only has broad adult age groups. Never invent a birth year.
  let strength;
  if (age == null) {
    if (meta.age !== 'young' && meta.age !== 'adult') return null;
    strength = meta.age === 'young' ? .92 : .59;
  } else {
    if (!Number.isFinite(age) || age < 18 || age > 50) return null;
    strength = 1 - .12*ramp(21,39,age) - .65*ramp(38,52,age);
  }
  const seed = strHash(meta.id);
  const vary = k => meta.id === 'hg_kamila' ? 0 : mix32(seed,k)/2147483648-1;
  const full = meta.build === 'full', broad = meta.build === 'broad';
  const slim = meta.build === 'slim';
  const cut = streetOutfit(meta.id);
  const skirt = cut?.source === 'Dress' || cut?.bottom === 'skirt' || cut?.bottom === 'flounce';
  return {
    scale: hipY/.90865, skirt, loose: cut?.source === 'Weekend_Warrior',
    clearance: cut?.source === 'BBQ_Barbara' ? .19 : cut?.inner ? .13 : 0,
    shape: strength*(full ? .49 : broad ? .76 : slim ? 1 : .9)*(1+.12*vary(1)),
    legs: strength*(full ? -.26 : broad ? .25 : slim ? 1 : .72)*(1+.23*vary(2)),
    width: strength*((full ? .036 : broad ? .024 : .012)+.014*vary(3)),
    waist: strength*((full ? .041 : broad ? -.007 : slim ? -.023 : -.017)+.019*vary(4)),
    lift: .013*vary(5),
  };
}

// A continuous field per layer keeps split UVs together. Fade out at the
// ankle, outside the torso and well below the shoulder and face seams.
function offset(d, body, x, y, z, skirt, loose, jacket) {
  const a = Math.abs(x), sign = Math.sign(x);
  const outer = 1-ramp(.253,.34,a);
  const thigh = ramp(.42,.66,y);
  const paired = skirt ? ramp(.60,.88,y) : 1;
  const taper = body.legs * ramp(.145,.213,y) * (1-ramp(.734,.865,y))
    * (.014+.077*thigh+.042*bell((y-.321)/.099));
  const axis = .166-.048*ramp(.28,.745,y);
  const depth = .047-.052*ramp(.305,.665,y);
  const narrow = taper * (skirt ? .21 : 1);
  const waist = body.waist*bell((y-1.071)/.118)*(1-ramp(1.165,1.255,y));
  const hip = body.width*bell((y-.897)/.106)*(1-ramp(1.03,1.115,y));
  d[0] = x*(hip+waist) - sign*(a-axis*paired)*narrow*ramp(0,.067,a);
  d[1] = 0;
  d[2] = z*(waist*(z<0 ? 1.28 : .68)+.34*hip)-(z-depth)*narrow*.95;
  if (loose && y>.62 && y<1.11 && z>0) {
    // Wide panels span both legs at the hem. Follow the envelope of the
    // hips without folding long triangles in the simplified garments.
    const fall = ramp(.64,.89,y-body.lift)*(1-ramp(.913,1.09,y-body.lift));
    // The top hangs from the spine while the trousers follow each thigh.
    // Leave room between the two during the back swing of the leg.
    const clearance = jacket ? body.clearance*ramp(.69,.85,y)*(1-ramp(.94,1.055,y)) : 0;
    d[2] += (body.shape*.16*fall+clearance)*z*ramp(0,.032,z);
  } else if (!loose && y>.754 && y<1.047 && z>0 && a<.25) {
    // Keep the waist fixed. Round the upper and outer hip, then blend into
    // the thigh for fitted layers.
    const h = y-body.lift;
    const rear = ramp(.005,.108,z)*ramp(.754,.815,y)*(1-ramp(.984,1.047,y))
      *(1-ramp(.169,.25,a))*body.shape;
    const u = (a-.073-.024*ramp(.838,.980,h))/.091;
    const upper = bell((h-.910-.017*u)/.086)*bell(.95*u);
    const lower = bell((h-.860-.014*u)/.059)*bell(u);
    const crest = bell((h-.945)/.066)*bell((a-.116)/.056);
    const centre = bell(a/.032)*.85;
    const seat = rear*(1-centre);
    d[0] += sign*seat*.0035*ramp(.054,.153,a)*bell((h-.900)/.08);
    d[1] += seat*(.0072*upper+.0035*lower);
    d[2] += seat*(.022*upper+.008*lower+.003*crest)
      - rear*(.004*centre+.004*bell((h-.80)/.030)*bell(u));
  }
  d[0] *= outer; d[1] *= outer; d[2] *= outer;
}

// Both HGM1 and HGF1 validate three original positions. Remember those
// nine coordinates and check the transformed positions for later changes too.
const markers = new WeakMap();
function samples(p) {
  const data = [];
  for (const i of [0,p.count>>1,p.count-1]) data.push(p.getX(i),p.getY(i),p.getZ(i));
  return data;
}

export function matchesHGSource(p, matches) {
  const mark = markers.get(p), live = samples(p);
  return live.every((v,i) => (!mark || v===mark.after[i]) && matches(mark ? mark.before[i] : v,i));
}

// Successive bind edits (body, then face) still validate against the file.
export function rememberShape(p, edit) {
  const before=markers.get(p)?.before ?? samples(p);
  edit();
  markers.set(p,{before,after:samples(p)});
}

// Run once when a mesh is decoded. The fitted shell replaces only a suffix
// of the surface, so it must not reshape the retained head and footwear.
export function applyHGFigure(g, body, first = 0) {
  if (!body) return;
  const { position:p, normal:n, feature } = g.attributes;
  const scale = body.scale, skirt = first===0 && body.skirt;
  const draped = skirt || (first===0 && body.loose);
  const before = first===0 ? samples(p) : null;
  const d = [0,0,0], a = [0,0,0], b = [0,0,0], c = [0,0,0];
  const e = .0001;
  for (let i=first; i<p.count; i++) {
    const y = p.getY(i)/scale;
    if (y<=.145 || y>=1.255 || feature.getX(i)>=2) continue;
    const x = p.getX(i)/scale, z = p.getZ(i)/scale;
    if (Math.abs(x)>=.34) continue;
    const jacket = first===0 && body.clearance>0 && feature.getX(i)===0;
    const loose = draped || jacket;
    offset(d,body,x,y,z,skirt,loose,jacket);
    if (Math.abs(d[0])+Math.abs(d[1])+Math.abs(d[2])<1e-7) continue;
    p.setXYZ(i,(x+d[0])*scale,(y+d[1])*scale,(z+d[2])*scale);
    // Inverse transpose of the local stretch retains the original smooth
    // normals across seams, including when clothing has its own topology.
    offset(a,body,x+e,y,z,skirt,loose,jacket);
    offset(b,body,x,y+e,z,skirt,loose,jacket);
    offset(c,body,x,y,z+e,skirt,loose,jacket);
    for (let j=0;j<3;j++) {
      a[j]=(a[j]-d[j])/e; b[j]=(b[j]-d[j])/e; c[j]=(c[j]-d[j])/e;
    }
    a[0]++; b[1]++; c[2]++;
    const nx=n.getX(i), ny=n.getY(i), nz=n.getZ(i);
    const u=nx*(b[1]*c[2]-b[2]*c[1])+ny*(c[1]*a[2]-c[2]*a[1])+nz*(a[1]*b[2]-a[2]*b[1]);
    const v=nx*(b[2]*c[0]-b[0]*c[2])+ny*(c[2]*a[0]-c[0]*a[2])+nz*(a[2]*b[0]-a[0]*b[2]);
    const w=nx*(b[0]*c[1]-b[1]*c[0])+ny*(c[0]*a[1]-c[1]*a[0])+nz*(a[0]*b[1]-a[1]*b[0]);
    const len=Math.sqrt(u*u+v*v+w*w)||1;
    n.setXYZ(i,u/len,v/len,w/len);
  }
  if (before) markers.set(p,{before,after:samples(p)});
}
