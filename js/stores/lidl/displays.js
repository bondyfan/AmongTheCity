import * as T from 'three';
import { lidlSigns } from './facade.js';
import { Geo } from '../fixgeo.js';
import { glassMaterial } from '../shellfx.js';
import { lamp,steel } from '../mcdonalds/materials.js';
import { inRing } from '../site.js';

const dark=0x23282b;

// A 1:1 square in a 4:1 far wordmark slot loses its stroke detail in
// oblique views. Use the same positions and a square sample up close.
// Exterior lighting stays on independently of the indoor closing timer.
export function lightBoxes(site,group,art) {
  const geo=new Geo();
  for(const s of lidlSigns(site)) {
    const [x,z]=site.local(s.x+s.nx*.202,s.z+s.nz*.202);
    const u=s.nx*site.ux+s.nz*site.uz,v=s.nx*site.nx+s.nz*site.nz;
    function face(tile,y,w,h) {
      const p=(a,b)=>[x+a*w*v,y+b*h,z-a*w*u];
      geo.quad(p(-.5,-.5),p(.5,-.5),p(.5,.5),p(-.5,.5),[u,0,v],null,art.tiles[tile]);
    }
    face(s.variant==='sq'?'mark':'hours',s.y,s.w,s.h);
    if(s.pole) face('times',s.y-s.h/2-.46,s.w,.77);
  }
  const m=new T.Mesh(geo.build(),new T.MeshBasicMaterial({map:art.texture,toneMapped:false}));
  m.name='Lidl • světelné boxy'; group.add(m);
  return ()=>{ m.removeFromParent();m.geometry.dispose();m.material.dispose(); };
}

export function vestibule(K,site,L,group,colliders) {
  const {box,panel}=K,{room,lane}=L,{r}=room;
  const [a,b]=room.from(site.door.x,site.door.z);
  const half=site.door.w/2;
  const length=Math.min(3.35,.35-a),end=a+length;
  const canFit=length>.93 && Math.abs(b-lane.c)<.35 && half>=1.48 &&
    [-1,1].every(s=>[.42,length/2,length].every(t=>inRing(site.ring,...room.at(a+t,b+s*half))));
  const entryWidth=Math.min(2.56,site.door.w-.2);
  panel('welcome',b,2.669,a-.285,entryWidth,.255);
  panel('exit',b,2.711,canFit ? end+.02 : a+.32,1.14,.36,Math.PI);
  if(!canFit) box(b,.015,a+.33,site.door.w,.03,.64,0x383d41);
  // Slim sensor posts flank the walk line. Leave the actual 3.4 m gate
  // lane passable without drawing a closed arm through pedestrians.
  for(const dir of [-1,1]) {
    const x=lane.c+dir*1.41;
    box(x,.66,L.aTill1-.15,.08,1.32,.42,dark);
    box(x,1.32,L.aTill1-.15,.084,.032,.42,0x68fd9a,lamp);
    box(x,.85,L.aTill1-.15,.09,.19,.433,0x07549c);
  }
  if(!canFit) return ()=>{};
  const glass=new Geo(), fl=site.floor+.03;
  const mid=a+length/2;
  box(b,2.662,mid,2*half+.15,.173,length,dark);
  for(const dir of [-1,1]) {
    const x=b+dir*half;
    box(x,1.29,end,.1,2.58,.1,dark);
    box(x,.13,mid,.1,.26,length,dark);
    box(x,1.08,mid,.08,.063,length,0xb7c5c8,steel);
    box(x,1.2,mid,.085,.023,length,0x0052ab);
    box(b+.78*dir,2.56,mid,.108,.042,length-.17,0xfffcf4,lamp);
    const u=x+r.u0;
    glass.quad([u,fl+.26,r.v1-a-.26],[u,fl+.26,r.v1-end],[u,fl+2.6,r.v1-end],[u,fl+2.6,r.v1-a-.26],[dir,0,0],0xffffff);
    colliders.push([u-.05,u+.05,r.v1-end-.05,r.v1-a-.26]);
  }
  box(b,.03,mid,site.door.w-.14,.035,length-.25,0x383d41);
  const m=new T.Mesh(glass.build(),glassMaterial());
  m.name='Lidl • zádveří';m.renderOrder=3;group.add(m);
  return ()=>{m.removeFromParent();m.geometry.dispose();};
}
