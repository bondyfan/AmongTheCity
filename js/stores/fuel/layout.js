import { roomOf } from '../layout.js';
import { hashK } from '../site.js';

// a runs in from the door, b from left to right. Reserve a straight
// central aisle, a cross aisle at the desk and a route back to the door.
export function fuelLayout(site) {
  const room=roomOf(site);
  const {r,at,W,D,bd}=room;
  const fixtures=[], colliders=[];
  function place(kind,a,b,w,d,h,turn=0) {
    const f={kind,a,b,w,d,h,turn};
    fixtures.push(f);
    const u=r.u0+b, v=r.v1-a;
    colliders.push([u-w/2,u+w/2,v-d/2,v+d/2]);
    return f;
  }
  function point(a,b) {
    const [x,z]=at(a,b);
    return {a,b,x,z};
  }

  // A deep service building also houses a stockroom behind the counter.
  const back=Math.min(D,13.4), desk=back-1.6;
  const left=hashK(site.key,115)<.5;
  const fromRack=b=>left ? b : W-b;
  const sign=left ? 1 : -1;
  const register=fromRack(W/2+Math.min(1.7,W*.18));
  const coffee=fromRack(W/2-Math.min(1.9,W*.21));
  place('counter',desk,W/2,W-.12,.87,1.04);
  place('service',back-.12,W/2,W,.24,2.9);
  const till=point(desk-.8,register);
  const shelfA=Math.min(4.5,desk-1.95);
  place('straps',shelfA,fromRack(.33),.62,2.42,2.38,sign);
  const shelf=point(shelfA,fromRack(.85));
  place('cooler',shelfA,fromRack(W-.42),.81,2.55,2.31,-sign);
  for (const dir of [-1,1]) {
    const x=dir>0 ? .32 : W-.32;
    if (shelfA>3.9) place('snacks',1.72,x,.6,1.84,1.59,dir);
    for (let a=shelfA+2.32; a<desk-1.65; a+=1.94) {
      place('snacks',a,x,.6,1.84,1.59,dir);
    }
    const span=dir>0 ? bd : W-bd;
    if (desk<6.6) continue;
    // Keep an open sightline from the automatic door to the register.
    for (let gap=3.12; gap<span-1.95; gap+=2.95) {
      const b=dir>0 ? gap : W-gap;
      for (let a=3.3; a<=desk-2.95; a+=1.9) place('island',a,b,1.03,1.84,1.33);
    }
  }
  // Leave the cashier visible beside the customer-facing display.
  const staff=[{a:desk+.78,b:register+sign*.65,role:'cashier'}];
  return {kind:'fuel',room,fixtures,colliders,staff,seats:[],shelf,till,left,back,desk,coffee,register};
}
