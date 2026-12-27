// Day of a non-leap year. Autumn sowings wrap through New Year.
// Emergence, spring growth, mature height, flower/head window, dry-down,
// harvest and cultivation vary between plots, even within a single variety.
const seasons = [
  null,
  [286,75,165,146,214,166,210,257,.94], // winter wheat, rye
  [88,88,168,152,221,173,217,264,.85],
  [271,68,149,130,194,149,188,234,.86], // winter barley
  [245,66,136,104,144,157,201,232,1.36], // winter rape
  [90,90,166,145,181,190,228,260,1.17],
  [121,121,215,193,298,232,295,325,2.52], // maize for grain
  [121,121,210,188,260,235,255,288,2.7], // silage
  [86,86,159,153,181,194,220,251,.95], // spring poppy
  [263,75,145,137,166,178,205,247,1.03],
  [111,111,194,184,227,224,269,300,1.76],
  [104,104,177,0,0,274,298,312,.47], // beet
  [119,119,166,157,186,223,248,263,.56],
  [103,103,170,152,182,214,248,277,.74], // pulses
  [285,74,139,145,245,273,292,285,.58], // perennial forage
  [97,97,145,132,165,173,216,253,1.1],
  [127,127,201,190,260,222,266,299,1.62],
  [107,107,161,151,194,188,219,252,.69]
];
export const TYPES=seasons.length;
export const VARIANTS=8;
export const isGrain=k=>k>=1&&k<=3;
export const isRape=k=>k===4||k===5||k===15;
export const isMaize=k=>k===6||k===7||k===16;
export const isPoppy=k=>k===8||k===9;
export function plantType(kind){
  return isGrain(kind)?kind===3?'barley':'grain':isMaize(kind)?'maize':
    isPoppy(kind)?'poppy':isRape(kind)?'rape':kind===10?'sun':kind===11?'beet':'pulses';
}

// The third tier samples every second or third site of the middle tier.
// Keep the full row frequency, random seed, orientation and wind phase.
export const spacing={
  grain:[.30,.26,.54,.46],barley:[.30,.26,.54,.46],rape:[.32,.29,.53,.46],
  maize:[.75,.205,.75,.35],sun:[.75,.26,.75,.44],poppy:[.31,.27,.48,.41],
  pulses:[.38,.33,.51,.46],beet:[.48,.29,.58,.44],
};

const mix=(a,b,t)=>a.map((v,i)=>v+(b[i]-v)*t);
const smooth=(a,b,x)=>{
  const t=Math.max(0,Math.min(1,(x-a)/(b-a)));
  return t*t*(3-2*t);
};

export function phenology(kind,day,variant=4) {
  const [emerge,start,full,from,to,ripe,cut,till,h]=seasons[kind];
  const d=day+(variant-3.5)*2;
  const autumn=emerge>cut;
  const shoots=autumn && (d>=emerge || d<start);
  let growth=shoots ? .105*smooth(emerge,emerge+28,d<start ? d+365 : d) :
    (autumn?.105:0)+(autumn?.895:1)*smooth(start,full,d);
  if (d>=cut && !shoots) growth=0;
  let dry=smooth(ripe,cut-5,d);
  let head=from ? smooth(from-5,from+5,d)*(1-smooth(to-6,to+3,d)) : 0;
  if (kind===14) {
    // Mown several times, with new leaves on the same roots.
    const since=d<145?d-75:(d-145)%51;
    if (d>=145 && d<286) growth=.12+.88*smooth(0,36,since);
    head*=smooth(.62,.95,growth);
  }
  const stubble=d>=cut && d<till && !growth && (kind<=10||kind===15||kind===16);
  if (!growth) head=0;
  if (shoots) dry=0;
  const height=stubble ? (isMaize(kind)?.19:.115) : h*growth;
  const flower=isGrain(kind)?[.65,.421,.12]:isRape(kind)?[1,.76,.012]:
    isPoppy(kind)?[.86,.78,.85]:kind===10?[1,.54,.007]:
    kind===17?[.32,.19,.68]:[.69,.55,.31];
  const grass=isGrain(kind), wax=isRape(kind)||isPoppy(kind);
  const green=grass?[.106,.215,.024]:wax?[.066,.153,.045]:[.074,.183,.022];
  const straw=grass?[.56,.337,.082]:[.28,.177,.054];
  const leaf=mix(green,straw,stubble?1:dry);
  const pigment=grass?mix([.23,.31,.047],flower,dry):flower;
  // Area seen between stems from above. A sunflower's disk is mostly
  // dark seed, with a thin fringe of yellow, even at peak flowering.
  const cap=grass?.46:isRape(kind)?.54:isPoppy(kind)?.17:kind===10?.044:kind===17?.15:.012;
  const cover=stubble?.29:smooth(0,.82,growth)*.81+smooth(0,.14,growth)*.16;
  const shade=stubble?1:grass?.73:isPoppy(kind)?.44:kind===10?.51:.59;
  const crown=mix(leaf.map(v=>v*shade),pigment,head*cap);
  const wild=grass ? smooth(131,146,d)*(1-smooth(175,200,d))*Number(growth>.48) : 0;
  return {height,growth,dry,head,stubble,leaf,pigment,crown,cover,wild};
}

export function seasonTable(day) {
  const table=new Float32Array(TYPES*VARIANTS*16);
  for(let id=VARIANTS;id<TYPES*VARIANTS;id++){
    const s=phenology(id>>3,day,id&7);
    table.set([s.height,s.head,s.dry,Number(s.stubble),...s.leaf,s.growth,
      ...s.pigment,s.wild,...s.crown,s.cover],id*16);
  }
  return table;
}
