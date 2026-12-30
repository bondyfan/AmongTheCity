// Worker-safe. Metres relative to the store's foundation. The same layout
// supplies the distant wordmarks and the close-up diffusers.
import { K } from '../../landmarkskit.js';
import { Frame } from '../../landmarksframe.js';
import { signBrand, signQuad } from '../signs.js';
import { apronOf, apronY } from '../site.js';

const graphite=0x293138, silver=0xadb7bf, white=0xe6e9eb;

export function lidlSigns(site) {
  const {hF,floor,spots,door,front}=site;
  const signs=[];
  function panel(x,z,nx,nz,y,w,h,variant='sq',pole=false) {
    signs.push({x,z,nx,nz,y,w,h,variant,pole});
  }
  const size=Math.min(2.75,front.len*.32);
  panel(door.x,door.z,site.nx,site.nz,hF+.12,size,size);
  // One logo on the glazed return, toward the approach.
  const side=site.segs.filter(s=>s.kind==='glass' && s.edge!==front.i)
    .sort((a,b)=>b.len-a.len)[0];
  if(side && side.len>3) {
    const start=site.local(...side.a)[1]>site.local(...side.b)[1] ? side.a : side.b;
    const k=Math.min(.48,4.4/side.len);
    const end=start===side.a ? side.b : side.a;
    panel(start[0]+k*(end[0]-start[0]),start[1]+k*(end[1]-start[1]),side.mx,side.mz,hF+.12,size,size);
  }
  const [hx,hz]=site.dw(spots.hours.u,.01);
  if(spots.hours.u>site.uL+.38 && spots.hours.u<site.uR-.38)
    panel(hx,hz,site.nx,site.nz,floor+1.53,.66,.825,'hours');
  const pole=spots.totem;
  if(pole) {
    const [x,z]=site.dw(pole.u,pole.v);
    const nx=pole.road ? site.ux : site.nx, nz=pole.road ? site.uz : site.nz;
    for(const dir of [1,-1]) panel(x,z,dir*nx,dir*nz,7.2,2.52,2.52,'sq',true);
  }
  return signs;
}

function signs(kit,site,ctx) {
  for(const s of lidlSigns(site)) {
    const {x,z,nx,nz,y,w,h,variant,pole}=s;
    const f=new Frame(kit,x,z,nx,nz);
    const r=w/2+.055,b=y-h/2-.055,t=y+h/2+.055;
    if(pole && (nx>0 || nx===0 && nz>0)) {
      const ground=kit.rel(x,z);
      kit.set(graphite,K.metal);
      f.box(-.25,.25,-.16,.16,ground-.3,b);
      kit.set(silver,K.metal);
      f.box(-.36,.36,-.23,.23,ground-.15,ground+.23);
      for(const u of [-r,r]) f.box(u-.065,u+.065,-.145,.145,b-.83,t+.025);
      kit.set(graphite,K.metal);
      f.box(-r,r,-.12,.12,b-.8,b);
      for(const d of [1,-1]) signQuad(ctx?.marks,signBrand(site.chain,'hours'),
        x+d*nx*.14,z+d*nz*.14,kit.ground+b-.41,.59,.74,nx*d,nz*d);
    }
    kit.set(variant==='hours' ? graphite : silver,K.metal);
    f.box(-r,r,pole?0:-.07,.145,b,t,null,true,true);
    if(!pole && variant==='sq') {
      kit.set(graphite,K.metal);
      for(const a of [-1,1]) f.box(a*r-.056,a*r+.056,-.11,.16,b-.16,t+.025);
    }
    signQuad(ctx?.marks,signBrand(site.chain,variant),x+nx*.17,z+nz*.17,kit.ground+y,w,h,nx,nz);
  }
}

// Folded aluminium fascia, shadow joint, recessed downlights and a continuous
// soffit. Cantilevered over the approach, with no footings in the parking lanes.
function awning(kit,f,a,b,d,y) {
  if(b-a<.4) return;
  kit.set(white,K.metal);
  f.box(a,b,0,d,y,y+.46,null,true,true);
  kit.set(silver,K.metal);
  f.box(a,b,d,d+.035,y+.045,y+.425);
  kit.set(graphite,K.metal);
  f.face('f',a,b,d,d+.045,y+.01,y+.045);
  kit.set(0xfff9e9,K.plaster); kit.gl=.95;
  for(let u=a+.72;u<b-.56;u+=2.05) f.flat(u-.4,u+.4,d*.66,d*.66+.1,y-.02,false);
}

// Clear the left finish post even above head height. The narrow opening
// in the short return is set out from the map corner, not from the door.
const mastOpening=[-4.32,-3.22,-3.04,-1.92];
function returnCanopy(kit,F,y) {
  const [a,b,z0,z1]=mastOpening;
  const rear=F.sub(0,-4.24);
  awning(kit,rear,-5.23,a,4.24,y);
  awning(kit,rear,b,0,4.24,y);
  awning(kit,rear,a,b,4.24+z0,y);
  awning(kit,F.sub(0,z1),a,b,-z1,y);
}

function carts(kit,site,F) {
  const {bay,side}=site.spots;
  if(!bay) return;
  const apron=apronOf(site,(x,z)=>kit.rel(x,z));
  const n=Math.min(15,Math.floor((bay.u1-bay.u0-.85)/.34));
  for(let j=0;j<2;j++) {
    const v=bay.v0+.43+.9*j;
    for(let i=0;i<n;i++) {
      const u=(side>0?bay.u0:bay.u1)+side*(.43+.34*i);
      const h=apronY(apron,u,v) ?? site.floor;
      const f=F.sub(u,v,h,side<0 ? Math.PI : 0);
      kit.set(silver,K.metal);
      const end=i===n-1?.4:0;
      f.box(-.34,end,-.26,.26,.54,.575);
      f.box(-.34,end,-.275,.275,.88,.915);
      for(const face of ['f','b']) {
        for(let x=-.33;x<end;x+=.083) f.face(face,x,x+.017,-.26,.26,.565,.88);
        for(const y of [.66,.78]) f.face(face,-.34,end,-.26,.26,y,y+.017);
      }
      if(i===0 || i===n-1) for(let z=-.245;z<.26;z+=.085)
        f.face(i===0?'l':'r',-.34,end,z,z+.016,.565,.88);
      if(i%3===0) {
        f.box(-.26,-.21,-.24,.24,.14,.56);
        f.box(-.3,.32,-.235,.235,.12,.17);
        kit.set(graphite,K.metal);
        for(const z of [-.2,.2]) f.box(-.29,-.16,z-.04,z+.04,0,.13);
      }
      kit.set(site.chain.sign.bg,K.metal);
      f.box(-.38,-.31,-.29,.29,.91,1.005);
    }
  }
}

export function lidlFacade(kit,F,s,ctx) {
  const {hF,chain,spots,floor}=s;
  const band=hF-chain.arch.bandH;
  for(const e of s.edges) {
    if(e.len<1) continue;
    const f=new Frame(kit,(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2,e.mx,e.mz),r=e.len/2;
    kit.set(0x68737c,K.metal);
    f.face('f',-r,r,0,.018,band,band+.045);
    const n=Math.ceil(e.len/3.5);
    for(let i=1;i<n;i++) {
      const u=e.len*i/n-r;
      f.face('f',u-.012,u+.012,0,.016,band,hF);
    }
    kit.set(0xdfe4e6,K.metal);
    f.box(-r,r,-.065,.055,hF-.095,hF);
  }
  const y=Math.min(4.44, floor+3.46);
  const dubina=spots.totem?.road;
  const len=Math.min(34,s.front.len);
  const lo=s.side>0?s.uL:s.uR-len;
  awning(kit,F,lo,lo+len,spots.canopy.d,y);
  if(dubina) {
    // Mapped L-shaped building=roof. The long leg is 3.65 m deep;
    // close the remaining short return to the entrance wing overhead.
    awning(kit,F.sub(s.uL-5.23,-4.24,0,-Math.PI/2),-28.85,4.24,3.64,y);
    returnCanopy(kit,F.sub(s.uL,0),y);
  }
  kit.set(graphite,K.metal);
  const w=s.door.w/2;
  F.box(-w-.2,w+.2,-.12,.26,floor+2.55,floor+2.86,null,true,true);
  for(const u of [-w,w]) F.box(u-.085,u+.085,0,.19,floor,floor+2.6);
  kit.set(0xfffbef,K.plaster); kit.gl=1;
  F.flat(-w,w,.06,.24,floor+2.54,false);
  signs(kit,s,ctx);
  carts(kit,s,F);
  kit.gl=0;
}

// Two banks of modules and a service corridor on the Hůrka roof.
export function dubinaRoof(kit,site) {
  const f=new Frame(kit,site.ox,site.oz,site.nx,site.nz,site.hF-.45);
  for(const z of [-14,-1]) {
    for(let i=0;i<23;i++) {
      const u=-23+i*2.08;
      kit.set(0x273b4d,K.metal);
      f.flat(u,u+1.93,z,z+10.2,.18);
      kit.set(0x6a7987,K.metal);
      for(let j=1;j<5;j++) f.flat(u,u+1.93,z+j*2-.02,z+j*2+.02,.2);
    }
    kit.set(0xbfc4c6,K.metal);
    f.box(27,30,z+1,z+4,0,1.05);
    kit.set(0x596268,K.metal);
    f.flat(27.25,29.75,z+1.25,z+3.75,1.07);
  }
}
