// Prague's newer street fronts. The material tables describe a coordinated
// render, window section, edge flashing and inset panel, all opaque.
import { BAYS, FAMILIES, WIN_W, rnd } from './typologycells.js';
import { WALL_MATERIALS } from './tiledata.js';
import { hexOf, wallFamily, wallTone } from './roofdata.js';
import { INTERIOR } from './config.js';

const mineral = [
  [0xe8e3d8,0x414446,0xcac6b9,0x967253], // oak recess in pale render
  [0xdad7cf,0x39464a,0xe5e1d7,0x768887],
  [0xe4ded2,0x514b45,0xc5bbab,0xa0664d],
  [0xc5c8c4,0x434a4d,0xe4e0d3,0x7d7771],
];
const metal = [
  [0xbec5c6,0x344047,0xb7bbb8,0x576a73],
  [0xc9c5b9,0x464441,0xccc6b8,0x8c785f],
  [0xa7b0b4,0x303b42,0x9ca8ac,0x4e5e62],
  [0xd2d1c9,0x3c4748,0xe0ded3,0x687d76],
];
const masonry = [0xc5b6a1,0x453e39,0xd3c7b5,0x81624e];
const entryHead=INTERIOR.groundLift+INTERIOR.entryH;

export function modernProfile(f,typ,kind,seed) {
  const material=WALL_MATERIALS[f.bm] || f.bm;
  // Use the same sash layout as facadeRows_ and buildingPlan. A mapped
  // glazed wall on a non-office also receives the atlas's grid.
  const family=typ==='office' ? (rnd(seed,80)<.5 ? 'officeBands' : 'officeGrid')
    : kind==='works' ? typ : wallFamily(f) ?? (typ==='shop' ? 'block' : typ);
  const industrial=kind==='works' && typ!=='pavilion';
  const alloy=material==='glass' || material==='metal' ||
    (!material && (industrial || typ==='office'));
  const palette=alloy ? metal : mineral;
  const [render,ink,trim,accent]=material==='brick' || material==='stone' ? masonry
    : material==='wood' ? mineral[0] : palette[(seed>>>4)%palette.length];
  const wall=hexOf(f.c) ?? wallTone(f,rnd(seed,0)) ?? render;
  return {kind,seed,wall,ink,trim,accent,family,classical:false,base:0x777773};
}

function blocked(doors,L,x,w) {
  return doors.some(d=>Math.abs(x-d.t*L)<(w+d.w)*.5+.09);
}

// Broad features are also drawn as faces in the merged street mesh. Span
// whole window modules, even on faceted buildings with a short last edge.
export function modernCourses(style,L,h,levels,fi,role,doors,put) {
  const {kind,family,seed,accent,ink,trim}=style;
  const last=fi===levels-1, shop=!fi && role===1;
  const n=Math.max(1,Math.round(L/WIN_W)), pw=L/n;
  const stripe=(y,height,depth,col)=>{
    // A projecting sign can be wider than the door underneath it.
    // Keep the entire shop cornice behind its front face.
    if(shop)depth=.135;
    // At tall sheds and shops the coping clears the pedestrian entrance.
    // Lower courses must be split at every door, including secondary ones.
    let a=.015;
    const span=b=>{ if(b-a>.16) put((a+b)/2,y,b-a,height,depth,col); };
    if(!fi && !(kind==='works' && y-height/2>entryHead+.6)) for(const d of doors) {
      span(d.t*L-d.w/2-.1);
      a=d.t*L+d.w/2+.1;
    }
    span(L-.015);
  };
  // The shared plinth already consumes one attachment every 5.5 m.
  const longBase=!fi && role===0 && L>55;
  const piers=(step,w,depth,col)=>{
    if(n<2)return;
    step=Math.max(step,Math.ceil(n/6));
    const start=1+(seed>>>9)%Math.min(step,n-1);
    const bottom=fi===1 && role===1 ? .46 : .013;
    for(let i=start;i<n;i+=step) {
      const x=i*pw;
      if(!fi && blocked(doors,L,x,w))continue;
      put(x,(h-.013+bottom)/2,w,h-.013-bottom,depth,col);
    }
  };
  if(kind==='works') {
    // The merged tier visits only the ground, first and last storeys of
    // works. Avoid vertical strips that would be interrupted on a tall mall.
    if(!fi && !shop && family==='hall') {
      // On sectional-door cells the middle joint runs through the shutter.
      const shutter=Math.floor(rnd(seed,9)*4096)%FAMILIES.hall.mid===2;
      if(shutter) {
        for(let i=BAYS;i<n;i+=BAYS) {
          if(!blocked(doors,L,i*pw,.19))put(i*pw,h/2,.19,h-.03,.204,trim);
        }
      } else piers(2+(seed&1),.18,.198,trim);
    } else if(!fi && !shop) piers(3,.23,.184,accent);
    if(last && !longBase) {
      // Keep the sign and the upper band of translucent sheet unobstructed.
      const lip=family==='pavilion' ? .41 : .213;
      stripe(h-.128,.195,lip,ink);
    }
    return;
  }
  if(shop) {
    stripe(h-.105,.15,.227,ink);
    return;
  }
  if(role===2 || family==='panel')return;
  if(family==='officeBands' || family==='functional') {
    // Continuous folded aluminium shelf at the head of the ribbon window.
    const top=FAMILIES[family].band[1]*h;
    if(!longBase)stripe(top+.106,.15,.32,ink);
    if(fi && L<=40 && family==='officeBands')stripe(h*.153,h*.227,.083,accent);
  } else {
    const grid=family==='officeGrid';
    const gap=pw*(1-(FAMILIES[family]?.frac ?? .54));
    const step=grid ? 2+(seed&1) : 3+(seed&1);
    // The intermediate pier sits entirely on the opaque part of a bay.
    piers(step,Math.min(gap*.69,grid ? .39 : .67),grid ? .31 : .108,
      grid && (seed&2) ? trim : accent);
    if(!longBase && (last || !fi || grid && fi%2===0))
      stripe(h-.087,.124,.193,grid ? ink : trim);
  }
}

// Finer parts are mounted on the existing breakable exterior panels. Keep
// complete sets along a long frontage instead of running out halfway along it.
export function modernBays(style,L,h,fi,role,row,rows,doors,n,put) {
  const {family,seed,ink,trim,accent}=style;
  const pw=L/n;
  if(pw<1.6 || family==='panel')return;
  const clear=(x,w)=>fi || !blocked(doors,L,x,w);
  // The door bays of a supermarket have solid returns. Keep the entire
  // frame within them. A mall has its own double-height glass portal.
  const market=family==='retail' && role===1 && rows.front==='ent';
  const shed=family==='hall' && role===0;
  if(!fi && (shed || market) && h>entryHead+.8 && L<=55 && doors.length===1) {
    const {t,w}=doors[0], x=L*t, left=x-w/2, right=x+w/2;
    const margin=market ? Math.min(left%pw,Math.ceil(right/pw)*pw-right) : Math.min(left,L-right);
    if(margin>.38) {
      for(const side of [-1,1]) {
        const u=x+side*(w/2+.123);
        put(u,entryHead/2,.196,entryHead,.157,ink);
        if(L<=38)put(u,.49,.204,.96,.234,accent);
      }
      put(x,entryHead+.098,w+.68,.144,.437,trim);
    }
  }
  if(!fi && role===0 && style.kind==='works') {
    // A metal service grille, below the clerestory. Leave the painted
    // loading doors intact and keep the slats on one solid wall panel.
    if(family==='pavilion' || h<3.6 || n<3 || L>38 ||
      family==='hall' && rows.variant%FAMILIES.hall.mid===2)return;
    const x=(seed&1 ? .5 : n-.5)*pw;
    if(!clear(x,pw))return;
    const y=h*.53, w=Math.min(1.42,pw*.62);
    put(x,y,w,.67,.092,ink);
    for(let i=-2;i<=2;i++)put(x,y+i*.12,w-.09,.053,.169,trim);
    return;
  }
  if(!row.band || row.solid || !row.frac)return;
  const low=row.band[0]*h, top=row.band[1]*h, width=pw*row.frac;
  if(row.store) {
    // Restaurants and mall portals have their own full-height glazing.
    // The real joints are on the bay boundaries in both cases.
    const step=Math.max(family==='pavilion' ? 1 : 2,Math.ceil(n/10));
    for(let i=1;i<n;i+=step) {
      if(!clear(i*pw,.095))continue;
      put(i*pw,h*.4,.095,h*.78,family==='pavilion' ? .29 : .204,accent);
    }
    return;
  }
  const bands=family==='officeBands', grid=family==='officeGrid';
  const strip=family==='functional', tall=family==='nova';
  const side=(seed&4) ? 1 : -1;
  // pragueNear splits a course every 5.5 m. Reserve room for split
  // courses and piers before spacing complete sets across the wall.
  const sections=Math.ceil(L/5.5)+(fi ? 0 : doors.length);
  const courses=(!fi && L<=55) || (fi && bands && L<=40) ? 2 : 1;
  const slots=36-sections*courses-(bands || strip ? 0 : 6);
  const sets=Math.max(1,Math.min(fi ? 9 : 7,Math.floor(slots/(bands || strip ? 2 : 3))));
  const stride=Math.ceil(n/sets);
  for(let i=0;i<n;i+=stride) {
    const x=(i+.5)*pw;
    if(!clear(x,pw) || rows.blank?.[i%BAYS] || rows.balc?.[i%BAYS])continue;
    const span=Math.min(width+.23,pw-.04);
    if(bands) {
      // Split only at existing mullions. A second blade every few modules
      // breaks up long runs without touching the actual glass.
      put(x,low-.056,span,.097,.171,trim);
      if(i && (i+seed)%3===0)put(i*pw,(low+top)/2,.083,top-low,.354,accent);
    } else if(grid) {
      put(x,top+.084,span,.127,.287,trim);
      put(x+side*(width/2+.067),(low+top)/2,.116,top-low,.343,accent);
      if(n<=7)put(x,low-.059,span,.091,.153,ink);
    } else {
      put(x,low-.052,span,.087,.221,ink);
      if(strip) {
        if((i+seed)%2)put(x,top+.216,span,.047,.414,trim);
      } else {
        // A deep reveal on one side casts shade over a French window.
        // Leave the original balcony, glazing and sill opening in place.
        put(x+side*(width/2+.087),(low+top)/2,.142,top-low,tall ? .309 : .178,ink);
        if(n<=7 || (i+seed)%3===0)put(x,top+.084,span,.118,tall ? .385 : .239,trim);
      }
    }
  }
}
