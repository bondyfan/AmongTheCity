import { INTERIOR as I } from '../../config.js';
import { local } from '../../panel-plan.js';
import { family } from './family.js';
import { kitchenDetails } from './kitchen.js';
import { livingDetails } from './living.js';
import { utilityDetails } from './utility.js';

const detail={...kitchenDetails,...livingDetails,...utilityDetails};

// A nominal room boundary can have been cut away for a landing, or by
// clipping the final wall panels at a courtyard. Check the real backing.
function hasWall(model,b,base,c,s) {
  if (!b.household.backed || !['counter','bed','sofa','tub','shower'].includes(b.household.variant)) return false;
  const span=b.propType==='counter' || b.propType==='tub' ? b.hx-.08 : .48;
  for (const x of [-span,0,span]) {
    const z=-b.hz-.205;
    if (!model.occupied?.(b.x+c*x+s*z,base+1.57,b.z-s*x+c*z)) return false;
  }
  return true;
}

// The same floor slabs already skip stairs and courtyards. Intersect
// their tops with the wet room instead of bridging gaps with a large quad.
function tileBath(model,b,items,base,seen) {
  const {fr,floors}=model.plan, {u,v}=local(fr,b.x,b.z);
  const room=floors[b.household.fi].rooms.find(r=>u>r.u0 && u<r.u1 && v>r.v0 && v<r.v1);
  if (!room || seen.has(room)) return;
  seen.add(room);
  for (const slab of model.pieces) {
    if (slab.kind!=='floor' || slab.dead || Math.abs(slab.top-base)>.002) continue;
    const pos=local(fr,slab.x,slab.z);
    const l=Math.max(room.u0+.08,pos.u-slab.hx), r=Math.min(room.u1-.08,pos.u+slab.hx);
    const a=Math.max(room.v0+.08,pos.v-slab.hz), f=Math.min(room.v1-.08,pos.v+slab.hz);
    if (l>=r || a>=f) continue;
    const x=(l+r)/2, z=(a+f)/2;
    items.push({x:fr.cx+x*fr.ux+z*fr.vx,y:base+.009,z:fr.cz+x*fr.uz+z*fr.vz,
      hx:(r-l)/2,hy:.003,hz:(f-a)/2,yaw:fr.yaw,col:0x9eb0aa,style:'terrazzo'});
  }
}

// All dimensions are local to the one surviving physical host. Batch.draw
// uses the existing panel apartment materials, shapes and visitor lifetime.
export function decorate(model,fi,focus,items) {
  const plan=model.plan, floor=plan.floors[fi], base=floor.y+.015, familyStyle=family(plan);
  const baths=new Set();
  const clear=(plan.floors[fi+1]?.y ?? floor.y+plan.sH)-I.slabT-base;
  for (const b of model.pieces) {
    const meta=b.household;
    if (b.dead || !meta || meta.fi!==fi || (b.x-focus.x)**2+(b.z-focus.z)**2>14**2) continue;
    const finish=detail[meta.variant];
    if (!finish) continue;
    const co=Math.cos(b.yaw), si=Math.sin(b.yaw);
    const put=(x,y,z,w,h,d,col,style='paint',angle=0,pitch=0)=>{
      items.push({x:b.x+co*x+si*z,y:base+y,z:b.z-si*x+co*z,
        hx:w*.5,hy:h*.5,hz:d*.5,yaw:b.yaw+angle,pitch,col,style});
    };
    const w=b.hx*2, d=b.hz*2, h=b.y+b.hy-base;
    const s=meta.flatStyle ? {...familyStyle,...meta.flatStyle} : familyStyle;
    put(0,-.002,0,w+.216,.003,d+.193,0x251d16,'contact');
    if (b.propType==='tub' || b.propType==='toilet') tileBath(model,b,items,floor.y,baths);
    finish({put,b,s,w,d,h,clear,backed:hasWall(model,b,base,co,si)});
  }
}
