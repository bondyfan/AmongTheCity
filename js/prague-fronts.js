// Prague street elevations. The survey seed is stable across tile ordering,
// worker transfers and the change from an atlas wall to an interactive house.
import { district, OLD, SUBURB, styleSeed } from './czech-districts.js';
import { praguePlace, oldTownK } from './praguezone.js';
import { rnd } from './typologycells.js';
import { slabCourses, slabBay } from './prague-slabs.js';
import { modernProfile, modernCourses, modernBays } from './prague-modern.js';
import { classicalProfile, classicalCourses, classicalBays } from './prague-classical.js';

const paint = {
  core: [0xdab576,0xe5ca93,0xd4a28a,0xd2a598,0xbcc89d,0xafbea0,0xb6c4ca,0xa5b3b7,0xe6d7bd,0xebe4d6,0xc69277,0xd5bea1],
  block:[0xe6d9bf,0xc8bcac,0xe6cec0,0xe0b989,0xb5bcb1,0xc6c4b8,0xebddc8,0xc49680,0xe4caa2,0xa9bbc0],
  villa:[0xeee4d0,0xdbccba,0xf2e5ce,0xdec091,0xd4d8c6,0xcaaa93,0xe7dbbd],
  garden:[0xeae3d8,0xd7d3c8,0xdfd5c7,0xf1eadc,0xe4ded6],
  slab:[0xe5dfcf,0xdacdb9,0xcbd4cf,0xd5dfe2,0xddd8cf,0xd6d2c1],
  tower:[0xba9f80,0xb8a184,0xc6ad8c],
};
const stone = [0xe8dfce,0xd7d0c3,0xf1eada,0xd8c6ae,0xe7d7be];
const base = [0x93806d,0x82766c,0x887d70,0xa4917d,0x96897b];
const enamel = [0x446472,0x646e60,0x925746,0x504139,0x4a5249,0x574b42];
const render = [0xca895f,0x648896,0xc9a160,0x978573,0x8a9b88,0x967064];
const eligible = new Set(['house','tenement','block','shop','civic','panel','hall','retail',
  'pavilion','functional','brick','office','nova']);

export function pragueProfile(f,typ,region) {
  if (!f._cz || region!=='cz' || f.sealed || f.y>.5 || !eligible.has(typ) ||
      f._liege || f._brand || !praguePlace(f)) return null;
  const seed=styleSeed(f), zone=district(f), [x,z]=f.o[0];
  const old=oldTownK(x,z)>rnd(seed,150);
  let kind;
  if (f.h>=16 && /vodárenská věž|vodojem/i.test(f.n??'')) kind='tower';
  else if (typ==='panel') kind='slab';
  else if (typ==='hall' || typ==='pavilion' || typ==='retail') kind='works';
  else if (typ==='functional' || typ==='nova' || typ==='office' || f.bm==='glass') kind='modern';
  else if (old && typ!=='brick') kind='core';
  else if (typ==='house') kind=zone===SUBURB || f.r==='flat' ? 'garden' : 'villa';
  else if (typ==='tenement' || zone===OLD || f._sq || (f.r && f.r!=='flat')) kind='block';
  else kind='modern';
  if(kind==='modern' || kind==='works')return modernProfile(f,typ,kind,seed);
  const classical=kind==='core'||kind==='block';
  const palette=paint[kind];
  const wall=f.n==='palác Kinských'?0xf5b6a1:palette[Math.floor(rnd(seed,0)*palette.length)];
  if (classical) {
    const profile=classicalProfile(f,kind,seed,wall,enamel[(seed>>>6)%enamel.length]);
    if (profile) return profile;
  }
  return {kind,seed,wall,classical,trim:stone[seed%stone.length],base:base[(seed>>>4)%base.length],
    ink:enamel[(seed>>>6)%enamel.length],accent:render[(seed>>>8)%render.length]};
}

// Same wall-local rectangles at both distances. The far tier uses just
// the face of each course. Near the player they have sides and depth.
// Coordinates are relative to one floor. No new structural wall pieces.
export function pragueCourses(style, L, h, levels, fi, role, doors, put) {
  const {kind,trim,base,ink,accent,classical,seed}=style;
  const last=fi===levels-1;
  if (L<3.6 || L>110 || h<2.35 || role>2) return;
  if (classical && style.order) return classicalCourses(style,L,h,levels,fi,role,doors,put);
  if (kind==='tower') {
    for (const x of [.21,L-.21]) put(x,h*.5,.405,h-.025,.082,trim);
    if (fi && (last || fi%3===0)) {
      put(L/2,.12,L,.23,.19,base);
      put(L/2,.3,L,.13,.28,trim);
    }
    if (fi>=3 && (last || fi%2) && L>4) {
      const w=last ? .92 : .5;
      for(const mid of last ? [.31,.69] : [.5]) {
        put(mid*L,h*.56,w+.32,h*.48+.32,.105,trim);
        put(mid*L,h*.56,w,h*.48,.139,0x3d3630);
        put(mid*L,h*.32-.11,w+.49,.18,.24,base);
      }
    }
    return;
  }
  if (!fi && role===0 && (classical || kind==='works' || kind==='modern')) {
    // Split around the full width of every mapped entrance.
    let a=0;
    const footing=b=>{
      if(b-a>.16) put((a+b)/2,.23,b-a-.015,.46,.088,classical ? base : ink);
    };
    for (const d of doors) {
      footing(d.t*L-d.w*.5-.045);
      a=d.t*L+d.w*.5+.045;
    }
    footing(L);
  }
  if (classical) {
    if (fi===1) {
      put(L/2,.193,L-.02,.11,.176,trim);
      put(L/2,.29,L-.02,.081,.235,trim);
    }
    if (last && levels>1) put(L/2,h-.17,L-.02,.16,.17,trim);
  } else if (kind==='slab') {
    slabCourses(style,L,h,levels,fi,role,doors,put);
  } else if (kind==='modern' || kind==='works') {
    modernCourses(style,L,h,levels,fi,role,doors,put);
  } else if (kind==='garden') {
    if (last || fi===0 || (levels<=5 && seed%2)) put(L/2,h-.087,L-.03,.136,.173,ink);
  } else if (kind==='villa' && last) {
    put(L/2,h-.266,L-.025,.139,.161,ink);
  }
}

// Near only. The caller provides one attachment per bay, so a damaged
// wall takes its moulding, shutter or sunshade with it.
export function pragueBays(style, L, h, levels, fi, role, row, rows, doors, n, put) {
  const {classical,kind,seed,ink,trim,base,accent}=style;
  if (role>1 || L<3.8 || L>90 || h<2.35 || fi>5 || kind==='tower') return;
  const pw=L/n, shop=row.store;
  if (classical && style.order && !shop) return classicalBays(style,L,h,levels,fi,row,rows,doors,n,put);
  const obstructed=(u,w)=>!fi && doors.some(d=>Math.abs(u-d.t*L)<(w+d.w)*.5+.04);
  const old=kind==='core';
  if(classical && !shop && L>5) {
    for(const side of [-1,1]) {
      const x=side<0 ? .235 : L-.235;
      if(obstructed(x,.5))continue;
      if(!fi) {
        const height=(h-.55)/5;
        for(let i=0;i<5;i++){
          const w=i%2 ? .32 : .46;
          put(side<0?w/2:L-w/2,.49+(i+.5)*height,w,height-.029,.12,trim);
        }
      } else {
        put(x,h*.5,.34,h-.048,.12,trim);
        put(x,h-.41,.46,.157,.197,trim);
        if (old) put(x,h-.27,.49,.103,.234,trim);
      }
    }
  }
  if(kind==='modern' || kind==='works')
    return modernBays(style,L,h,fi,role,row,rows,doors,n,put);
  if(!row.band || row.solid || pw<1.6) return;
  const low=row.band[0]*h, top=row.band[1]*h;
  const width=pw*row.frac;
  const span=Math.min(width+.45,pw-.12);
  for(let i=0;i<n;i++){
    const x=(i+.5)*pw;
    if(obstructed(x,pw) || !shop && (rows.blank?.[i%4] || rows.balc?.[i%4])) continue;
    if(shop){
      // A low kick plate and twin jambs stop short of the glass.
      for(const sign of [-1,1]) put(x+sign*(width*.5+.055),top*.5,.086,top,.123,ink);
      put(x,low*.47,width+.04,low*.93,.149,base);
    } else if(classical){
      // A recessed spandrel with a raised moulded perimeter. The piano
      // nobile has a projecting hood, repeated in a lighter upper order.
      if(fi && low>.59 && (fi===1 || seed%3===0)){
        const y=low-.24, w=width*(old ? .84 : .77);
        put(x,y,w,.248,.082,trim);
        put(x,y,w-.16,.122,.11,style.wall);
      }
      if(top+.32<h && (fi===1 || old && fi<3)) {
        put(x,top+.244,span,.09,.264,trim);
        for(const sign of [-1,1]) put(x+sign*width*.38,top+.133,.136,.186,.171,trim);
        if(old && (seed&1))put(x,top+.292,.27,.189,.301,trim);
      }
      if(!fi && low>.54) put(x,low-.145,span,.12,.143,trim);
    } else if(kind==='villa'){
      const w=Math.min(.32,(pw-width)*.5-.14);
      if(w>.12 && seed%3===0) for(const side of [-1,1]){
        const u=x+side*(width*.5+w*.5+.1);
        put(u,(low+top)*.5,w,top-low,.094,ink);
        for(const y of [low+.145,top-.145])put(u,y,w+.025,.079,.12,base);
      }
      else put(x,top+.102,span,.143,.173,trim);
    } else if(kind==='garden'){
      if((i+seed)%3===0 && pw-width>.34)
        put(x-width*.5-.1,(top+low)*.5,.126,top-low,.233,ink);
      if (fi<3) put(x,top+.083,span,.096,.264,trim);
    } else if(kind==='slab') {
      slabBay(style,x,i,fi,pw,width,low,put);
    }
  }
}
