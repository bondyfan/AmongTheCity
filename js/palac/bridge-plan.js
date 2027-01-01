import { BASE,H,worldAt,local } from './plan.js';

// Local metres in the mall frame. The opening is the aisle between
// UNCS and Knihy Dobrovský. Keep the span level above the trolley wires.
export const entrance=91.95, half=2.1;
export const west=entrance-half, east=entrance+half;
export const gallery=3.45;
export const southLimit=-57;

export function bridgeClearance(x,z,pad) {
  const {u,v}=local(x,z);
  const touches=(a,b,c,d)=>u>=a-pad&&u<=c+pad&&v>=b-pad&&v<=d+pad;
  return touches(west,-46.3,east,0)||touches(79.8,-5,west,-1.2)||
    touches(east,-40.7,113,-36.3)||touches(45.5,-56,49.3,-46.3)||
    touches(47.4,-49.55,148.5,-46.3)||touches(79,-38.7,87,-31.3);
}

export function bridgePlan(sample) {
  const ground=(u,v)=>{
    const {x,z}=worldAt(u,v);
    return sample(x,z)-BASE+.025;
  };
  const sections=[];
  // Each rectangle has a single uphill axis, shared by tread tops,
  // stringers, rail posts and feet. Flat landings meet full-width ends.
  function run(u,v,x,z,y,top=y,alongV=false,stairs=false) {
    const count=stairs?Math.ceil(Math.abs(top-y)/.17):0;
    const rise=top-y;
    const height=t=>{
      if(!count)return y+rise*t;
      const step=rise>0?Math.ceil(t*count):Math.floor(t*count);
      return y+rise*step/count;
    };
    sections.push({u,v,x,z,y,top,alongV,count,height});
  }
  run(west,-21.5,east,0,H);
  run(west,-36.3,east,-21.5,gallery,H,true);
  run(west,-46.3,east,-36.3,gallery);
  run(47.4,-49.55,148.5,-46.3,gallery);

  // North return stair alongside the red part of the facade.
  const north=ground(88.15,-2.15), mid=(north+H)/2;
  run(79.8,-5,81.8,-1.2,mid);
  run(81.8,-3.1,88.15,-1.2,mid,north,false,true);
  run(81.8,-5,88.15,-3.1,mid,H,false,true);
  run(88.15,-5,west,-3.1,H);

  // Return ramp next to the glass cube on the south side.
  const street=ground(east,-39.6), turn=(gallery+street)/2;
  run(east,-38.5,110.7,-36.3,gallery,turn);
  run(110.7,-40.7,113,-36.3,turn);
  run(east,-40.7,110.7,-38.5,street,turn);

  // A second way off the gallery at its western end.
  const foot=ground(46.45,-49.55), landing=(gallery+foot)/2;
  run(45.5,-56,49.3,-54.3,landing);
  run(45.5,-54.3,47.4,-49.55,landing,foot,true,true);
  run(47.4,-54.3,49.3,-49.55,landing,gallery,true,true);
  const pavilion=ground(83,-35);
  return {
    sections,ground,mid,turn,landing,north,street,foot,pavilion,
    floor(u,v,max) {
      if(v>0||v<southLimit||u<45||u>149)return -Infinity;
      const roof=BASE+pavilion+7.28;
      if(max>=roof&&Math.abs(u-83)<4.035&&Math.abs(v+35)<3.695)return roof;
      for(const s of sections){
        if(u<s.u-1e-6||u>s.x+1e-6||v<s.v-1e-6||v>s.z+1e-6)continue;
        const t=s.alongV?(v-s.v)/(s.z-s.v):(u-s.u)/(s.x-s.u);
        const h=BASE+s.height(Math.max(0,Math.min(1,t)));
        if(h<=max+1e-6)return h;
      }
      return -Infinity;
    }
  };
}
