import { signBrand } from '../signs.js';
import { chainById } from '../chains.js';

// An indoor venue records a point, not the boundary of the supermarket.
// Keep the mall plan intact, including every other tenant and entrance.
export function* stampAlbert(buildings,v,inside) {
  if(!v.p || !/^albert\b/i.test(v.n || v.b))return;
  let i=0;
  for(const f of buildings) {
    if(++i%1500===0)yield;
    if(f.u!=='mall' || !f.o || f.sealed || f.y>.5 || f.t==='roof')continue;
    if(!inside(f.o,...v.p) || f.i?.some(h=>inside(h,...v.p)))continue;
    f._albert=v.p.slice();
  }
}

export function albertTenant(out,plan,push) {
  const [x,z]=plan.albert,{fr}=plan, floor=plan.floors[0];
  if(!plan._foot(x,z,1.45))return;
  const top=floor.y+plan.sH-.19;
  const height=Math.min(.307,(top-floor.y-2.52)*.5);
  if(height<.16)return;
  const y=Math.min(floor.y+3.12,top-height-.075);
  const place=(u,v,h,w,d,col,kind='prop')=>push(out,x+u*fr.ux,h,z+u*fr.uz,w,v,d,fr.yaw,col,kind,true,1,1);
  const mark=signBrand(chainById('albert'),'band');
  const p=place(0,height,y,4*height,.075,mark.sign,'sign');
  Object.assign(p,{signText:'Albert',signBg:mark.sign,signFg:mark.trim,shopMark:mark});
  place(0,.031,y-height-.031,4*height,.075,0x87bf39);
  // Under an atrium opening, take the hangers up to the actual roof.
  const u=(x-fr.cx)*fr.ux+(z-fr.cz)*fr.uz, v=(x-fr.cx)*fr.vx+(z-fr.cz)*fr.vz;
  let ceiling=top;
  for(const f of plan.floors.slice(1)) {
    if(!f.open.some(r=>u>r.u0 && u<r.u1 && v>r.v0 && v<r.v1))break;
    ceiling=f.y+plan.sH-.19;
  }
  const half=(ceiling-y-height)*.5;
  for(const u of [-3*height,3*height])place(u,half,ceiling-half,.018,.018,0x22292c);
}
