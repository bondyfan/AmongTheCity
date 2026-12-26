// Centimetres occupy the same raster as lawns. These two values also
// identify parcels whose management matters to the Ultra planting pass.
export const FIELD = 31, PASTURE = 48;
const arable = new Set(['farmland','farmyard','vineyard','orchard','allotments','greenhouse_horticulture']);
const surveyed = new WeakMap();

// The older Czech map flattens fields and grassland into "grass". Only
// infer cultivation on large, regular lots, using the whole parcel in a
// frame aligned to its longest side. Never override an explicit land use.
export function parcelHeight(g, height) {
  if (arable.has(g.t)) return FIELD;
  if (g.t==='village_green' || g.t==='recreation_ground') return 17;
  if (g.t!=='grass' || height!==PASTURE) return height;
  if (surveyed.has(g)) return surveyed.get(g);
  let length=0, dx=0, dz=0, area=0, prev=g.o.at(-1);
  for (const point of g.o) {
    const x=point[0]-prev[0], z=point[1]-prev[1], d=x*x+z*z;
    if (d>length) { length=d; dx=x; dz=z; }
    area+=point[0]*prev[1]-point[1]*prev[0];
    prev=point;
  }
  area=Math.abs(area)*.5;
  if (area>24000 && length>0 && !g.i?.length) {
    let a=Infinity,b=Infinity,c=-Infinity,d=-Infinity;
    for (const [x,z] of g.o) {
      const u=x*dx+z*dz, v=x*dz-z*dx;
      a=Math.min(a,u); b=Math.min(b,v); c=Math.max(c,u); d=Math.max(d,v);
    }
    const fill=area*length/((c-a)*(d-b));
    if (fill>.78 || (area>140000 && fill>.58)) height=FIELD;
  }
  surveyed.set(g,height);
  return height;
}

const clamp=x=>Math.max(0,Math.min(1,x));
function smooth(x) { x=clamp(x); return x*x*(3-2*x); }
function seed(i,j,k) {
  let n=Math.imul(i,374761393)^Math.imul(j,668265263)^k;
  n=Math.imul(n^(n>>>13),1274126177);
  return ((n^(n>>>16))>>>0)/4294967296;
}

function patch(x,z,salt) {
  const a=Math.floor(x),b=Math.floor(z),u=smooth(x-a),v=smooth(z-b);
  return (1-v)*((1-u)*seed(a,b,salt)+u*seed(a+1,b,salt))+
    v*((1-u)*seed(a,b+1,salt)+u*seed(a+1,b+1,salt));
}

// One continuous sward, sampled on both lattices. The hay cut is broad,
// the lodged streaks run along the slope of the swath, and flowers spread
// over a few metres. No camera, chunk or frame enters these functions.
export function meadowAt(out,x,z,cm,edge,fine,jitter,variation) {
  const u=.84*x+.54*z, v=.84*z-.54*x;
  const strip=patch(u*.024,v*.039,4317);
  const local=patch(x*.29,z*.29,9311);
  const ripple=patch(u*.26,v*1.17,211);
  const apron=smooth((edge.distance-.12)/1.62);
  const field=cm===FIELD && !edge.bank;
  const shade=edge.forest ? .55+.45*local : 0;
  // A cut follows a run of the mower. Reduce flowers and seed stalks in
  // the swath, leaving the unmown headland against the trees and hedges.
  const cut=field ? 0 : (1-shade)*smooth((.34-strip+.09*(ripple-.5))/.16);
  const dry=clamp(.05+.69*patch(x*.055,z*.055,527)+.42*(local-.42)+
    .19*(variation-.5)+.28*cut-.28*shade);
  const laid=smooth((ripple+.21*dry-.79)*4.8)*(1-cut)*apron;
  const swath=Math.sin(2.6*v+.17*local+.034*u);
  const leaf=.26+.29*local+.16*jitter+.11*(ripple-.5)+.06*shade;
  let height=field ? .23+.026*swath+.045*local+.07*jitter :
    (leaf*(1-cut)+(.125+.025*swath+.058*jitter)*cut)*(1-.59*laid);
  height=.104+(height-.104)*apron;
  out.height=height;
  out.lean=field ? 0 : (.035+.215*laid+.03*ripple)*apron;
  const brightness=(.72+.35*variation+.17*ripple)*(1-.25*shade)*(1+.12*swath*cut);
  out.r=brightness*(field ? 1.06+.19*dry : .54+dry*.95);
  out.g=brightness*(field ? .97 : 1.1-.20*dry);
  out.b=brightness*(field ? .66 : .91-.23*dry);
  out.plant=0;
  if (!fine || field || edge.distance<.65 || height<.23 || cut>.45 || laid>.68) return;
  const colony=patch(u*.35,v*.52,3211);
  const bloom=smooth((colony-.50)*4.4)*(.94-.37*dry);
  if (variation<bloom) {
    const variety=patch(x*.099,z*.099,893);
    out.plant=variety<.36 ? 3 : variety>.62 ? 4 : 2;
  } else if (jitter<.43+.4*local) out.plant=1;
}
