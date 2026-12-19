// The Belgian extract contains many building=yes lots with the same estimated
// 7.4 m height. Find the actual street edge before deciding which are houses.
// Stamp the feature once before party walls so workers and shells agree.
import { rnd } from '../typologycells.js';

export const inOutremeuse = (x,z) => x>=3010 && x<=3920 && z>=-146230 && z<=-145090;
const downtown = (x,z) => x>=1850 && x<=3920 && z>=-146650 && z<=-143300;
const lots = new Set(['yes','house','residential','apartments','terrace','retail','commercial']);
const food = /^(restaurant|fast_food|cafe|pub|bar|ice_cream)$/;
const main = /^(Rue Puits-en-Sock|Rue Saint-Pholien|Rue des Guillemins|Rue de la Cathédrale|Rue Saint-Paul)$/;
const brick = [0xa65842,0x985444,0xb26b53,0x894637,0x954c39,0xbd7252];
const render = [0xe8dec9,0xc0b7a9,0xd3cfc2,0xe6dbcc,0xc6b29a];
const labels = ['BOULANGERIE','LIBRAIRIE','FLEURISTE','ÉPICERIE','COIFFURE','BOUTIQUE','PÂTISSERIE'];
const bistros = ['BRASSERIE','CAFÉ','CHEZ NOUS','TAVERNE'];
// Neighbouring lots should read as independent trades, even when the map
// knows nothing about the tenant. Mapped names always win.
const trades=['CHOCOLATIER','ART & CADRES','TRAITEUR','FLEURS','COIFFURE','LAVERIE','FRITERIE','LIBRAIRIE',
  'LA CAVE','PÂTISSERIE','BIJOUTERIE','BOULANGERIE','TABAC • PRESSE','CHAUSSURES','SALON DE THÉ','OPTICIEN',
  'LE FOURNIL','ÉPICERIE FINE','MODE','CORDONNERIE','TÉLÉPHONIE','CAFÉ • BAR','BRASSERIE','DÉPÔT VENTE'];
const shops=[0x243b51,0x84422c,0x214943,0x632431,0x28312e,0x36486a,0x932922,0x4a3733,0xe2d8be,0xc0ad8e];
const stones=[0xb8b3ab,0xe9e1d3,0xb6aba0,0x9a938e,0xd9ccb4,0xa9b2b1,0x92877e];
const tones = [0x21413e,0x6a2c31,0x273440,0x44332f,0x34493b,0x292a2b];
const pick = (a,id,s) => a[Math.floor(rnd(id,s)*a.length)];

export function liegeSign(f, generic) {
  const lg=f._liege;
  if (!lg || (!generic && !lg.shop)) return null;
  if(lg.cleaner) return {label:"CLEAN’IN",sign:0xa0362d,trim:0xfff8de,fg:0xfff8de};
  const label=f.n?.toUpperCase().slice(0,20) ||
    (f.u ? ({bakery:'BOULANGERIE',pharmacy:'PHARMACIE',butcher:'BOUCHERIE',hairdresser:'COIFFURE',
      convenience:'ÉPICERIE',supermarket:'SUPERMARCHÉ',clothes:'MODE',fast_food:'SNACK'})[f.u] ??
      (food.test(f.u) ? f.u==='cafe'?'CAFÉ':f.u.toUpperCase() : 'BOUTIQUE')
      : pick(lg.puits ? trades : lg.alley ? bistros : labels,f._id,128));
  if(lg.puits) {
    const sign=pick(shops,f._id,129),ink=sign>=0xc00000?0x30271e:0xffefd7;
    return {label,sign,trim:ink,fg:ink};
  }
  return {label,sign:pick(tones,f._id,129),trim:0xe4dac7,fg:0xfff0d7};
}

const key = (x,z) => x*16384+z;
function indexStreets(roads) {
  const grid=new Map();
  for (const r of roads) {
    if (!r.n || r.br || (!r.d && r.t!=='pedestrian' && r.n!=='Rue Roture')) continue;
    for (let i=1;i<r.p.length;i++) {
      const [x,z]=r.p[i-1], [ex,ez]=r.p[i];
      if (!downtown(x,z) && !downtown(ex,ez)) continue;
      const dx=ex-x,dz=ez-z,l2=dx*dx+dz*dz;
      if (l2<.01) continue;
      const seg={x,z,dx,dz,l2,name:r.n,reach:Math.min(18,(r.w ?? 5)*.5+9)};
      for(let a=Math.floor((Math.min(x,ex)-18)/40);a<=Math.floor((Math.max(x,ex)+18)/40);a++)
        for(let b=Math.floor((Math.min(z,ez)-18)/40);b<=Math.floor((Math.max(z,ez)+18)/40);b++) {
          const k=key(a,b);
          if(!grid.has(k)) grid.set(k,[]);
          grid.get(k).push(seg);
        }
    }
  }
  return grid;
}

function streetEdge(o,grid) {
  let best=Infinity,front=-1,name;
  for(let i=0;i<o.length;i++) {
    const [a,b]=o[i],[c,d]=o[(i+1)%o.length],x=(a+c)/2,z=(b+d)/2;
    const run=grid.get(key(Math.floor(x/40),Math.floor(z/40)));
    const len=Math.hypot(c-a,d-b);
    if (!run || len<2.1) continue;
    for(const s of run) {
      const u=Math.max(0,Math.min(1,((x-s.x)*s.dx+(z-s.z)*s.dz)/s.l2));
      const gap=Math.hypot(x-s.x-u*s.dx,z-s.z-u*s.dz);
      if(gap>s.reach) continue;
      const alignment=Math.abs((c-a)*s.dx+(d-b)*s.dz)/(len*Math.sqrt(s.l2));
      const score=gap+9*(1-alignment)-.22*Math.min(len,9);
      if(score<best) { best=score; front=i; name=s.name; }
    }
  }
  return {front,name};
}

export function* stampLiege(buildings,roads) {
  const grid=indexStreets(roads);
  let count=0;
  for(const f of buildings) {
    if(++count%512===0) yield;
    if(!lots.has(f.t) || f.y || f.sealed || f._liege!==undefined || !f.o?.length ||
        !downtown(...f.o[0]) || f.h<6 || f.h>17 || f.i?.length ||
        /^(school|office|bank|hospital|college|university|place_of_worship|hotel|theatre|museum|parking)$/.test(f.u)) continue;
    let area=0;
    for(let i=0;i<f.o.length;i++) {
      const [x,z]=f.o[i],[a,b]=f.o[(i+1)%f.o.length];
      area+=x*b-z*a;
    }
    area=Math.abs(area)/2;
    if(area<19 || area>470) continue;
    let {front,name}=streetEdge(f.o,grid);
    // The cleaner's side wall is closer to Roture than its shop window is
    // to the Puits-en-Sock axis. Match the frontage, never a tile index.
    const cleaner=Math.abs(f.o[0][0]-3404)>12 || Math.abs(f.o[0][1]+145613)>16 ? -1 : f.o.findIndex(([x,z],i)=>{
      if(Math.hypot(x-3408.2,z+145608.2)>.25) return false;
      const [a,b]=f.o[(i+1)%f.o.length];
      return Math.hypot(a-3404.2,b+145612.8)<.25;
    });
    if(cleaner>=0) {front=cleaner;name='Rue Puits-en-Sock';}
    const puits=name==='Rue Puits-en-Sock';
    if(front<0 && (area<45 || !inOutremeuse(...f.o[0]))) continue;
    const id=f._id,alley=name==='Rue Roture',high=main.test(name),quay=name?.startsWith('Quai ');
    const shop=front>=0 && !f.u && !f.n && (cleaner>=0 || rnd(id,125)<(high ? .77 : alley ? .55 : 0));
    const masonry=f.bm==='brick'||(!f.c&&!f.bm&&rnd(id,126)<(puits ? .38 : alley ? .46 : .72));
    const variant=masonry ? Math.floor(rnd(id,127)*3) : 3;
    const color=pick(masonry?brick:puits?stones:render,id,130);
    f._liege={front,shop,alley,variant,color};
    if(puits) { f._liege.puits=true; if(cleaner>=0) f._liege.cleaner=true; }
    // Only the unsurveyed default. Never change a tagged level count.
    if(front>=0 && !f.lv && f.h===7.4 && f.t==='yes' && f.r==='gabled') {
      const p=rnd(id,131);
      const levels=alley ? (p<.51?2:3) : quay && area>115 ? (p<.45?5:7)
        : high || name==='Place du Congrès' ? (p<.65?3:4) : (p<.22?2:p<.84?3:4);
      f.h=Math.round((.65+levels*(3.14+.26*rnd(id,132)))*10)/10;
      if(levels>=5) { delete f.r; f._liege.modern=true; }
    }
  }
}

// Short Belgian shopfronts often have just two bays. Restrict signs to
// the actual street side in both the solid shell and the chunk mesh.
export function shopEdges(edges,front,over) {
  return front>=0 ? edges.filter(e=>e.i===front && e.L>=3.3) : edges.slice(0,over?1:2).filter(e=>e.L>=8);
}
