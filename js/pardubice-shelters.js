import { K } from './landmarkskit.js';
import { Frame } from './landmarksframe.js';
import { CHUNK } from './config.js';
import { stops } from './pardubice-square.js';

// The three kerbside shelters on the 9 July 2026 view from Pernerka.
// Local +v faces the bus lane. The entire boarding side stays open.
const back=-.87, side=4.05, end=.69, soffit=2.58, top=2.7;
const benches=[-2.1,2.1];
const axes=(kit,at,y=0)=>new Frame(kit,...at,.018,-1,y);

function build(kit,f,l) {
  const F=axes(kit,l.at);
  kit.set(0x29383c,K.metal);
  for(const v of [-1.03,1.03])
    F.box(-4.24,4.24,v-.055,v+.055,soffit,top,null,true,true);
  for(let i=-3;i<=3;i++) {
    const u=i*side/3;
    F.box(u-.046,u+.046,-1.03,1.03,soffit,top,null,true,true);
    F.box(u-.036,u+.036,back-.036,back+.036,0,soffit);
  }
  for(const u of [-side,side]) F.box(u-.04,u+.04,end-.04,end+.04,0,soffit);
  for(const y of [.37,2.46]) {
    F.box(-side,side,back-.029,back+.029,y,y+.048,null,true,true);
    for(const u of [-side,side]) F.box(u-.029,u+.029,back,end,y,y+.048,null,true,true);
  }
  for(const u of benches) {
    kit.set(0x384044,K.metal);
    for(const a of [u-1,u+1]) F.box(a-.05,a+.05,-.76,-.28,0,.62);
    kit.set(0x906744,K.wood);
    for(let i=0;i<3;i++) {
      const v=-.75+i*.17;
      F.box(u-1.42,u+1.42,v,v+.15,.61,.67,null,true,true);
    }
    F.box(u-1.42,u+1.42,-.8,-.73,.86,1.08,null,true,true);
    kit.set(0xffefd9,K.metal);
    kit.gl=.6;
    F.flat(u-.75,u+.75,.98,1.08,soffit-.012,false);
  }
}

function solids(f,l) {
  const F=axes(null,l.at);
  const piece=(a,b,c,d,bot,top)=>({ring:F.ring(a,b,c,d),bot,top});
  return [piece(-4.24,4.24,-1.08,1.08,soffit,top),
    piece(-side,side,back-.04,back+.04,0,soffit),
    ...[-side,side].map(u=>piece(u-.04,u+.04,back,end,0,soffit)),
    ...benches.map(u=>piece(u-1.42,u+1.42,-.8,-.26,0,.67))];
}

export const stopShelters=stops.map(({at},i)=>({
  id:'pardubice-pristresek-'+i, at, r:.35, area:16.7, tol:.09, kind:'roof',
  sky:true,top,build,solids,
}));

const cells=new Set(stops.map(({at:[x,z]})=>Math.floor(x/CHUNK)+','+Math.floor(z/CHUNK)));

// Use the city's existing two-sided shelter glass atlas. Opaque landmark
// windows would hide the benches and turn into lit rooms after dark.
export function shelterPanes(deco,cell,key,terrain) {
  if (!cells.has(key)) return;
  for(const f of cell.buildings??[]) {
    if (f._home!==key || f._pernerShelter==null) continue;
    const {at}=stops[f._pernerShelter];
    const y=f._gy ?? terrain.heightAt(...at);
    const F=axes(null,at,y);
    for(let i=-3;i<3;i++) {
      const a=i*side/3,b=(i+1)*side/3;
      const [x,z]=F.xz((a+b)/2,back);
      deco.panel('glass',x,y+1.44,z,b-a-.04,2.06,F.nx,F.nz,'glass');
      const p=[F.P(a,-1,2.65),F.P(b,-1,2.65),F.P(b,1,2.65),F.P(a,1,2.65)];
      deco.quad('glass',...p);
      deco.quad('glass',...p.reverse());
    }
    for (const u of [-side,side]) {
      const [x,z]=F.xz(u,(back+end)/2);
      deco.panel('glass',x,y+1.44,z,end-back-.04,2.06,F.ux,F.uz,'glass');
    }
    const [x,z]=F.xz(-3.42,back+.055);
    deco.panel('timetable',x,y+1.63,z,.46,.66,F.nx,F.nz);
  }
}
