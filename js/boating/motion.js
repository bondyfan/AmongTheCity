import { roomToSail, supportsBoats } from './navigation.js';

export const clamp = (x,l,h)=>Math.max(l,Math.min(h,x));
export const ease = (x,target,k,dt)=>x+(target-x)*(1-Math.exp(-k*dt));
export const wrap = h=>Math.atan2(Math.sin(h),Math.cos(h));

export function craft(type,w,x,z,heading) {
  return {type,w,x,z,heading,speed:0,drift:0,yaw:0,pitch:0,roll:0,heave:0,vy:0,
    flow:{fx:0,fz:0},probe:0,moored:true,blocked:false};
}

function overlaps(b,x,z,h,others,pad=0) {
  for(const a of others) {
    if (a===b || a.w!==b.w) continue;
    const dx=x-a.x,dz=z-a.z;
    if (dx*dx+dz*dz>81) continue;
    const r=(a.type.beam+b.type.beam)*.51+pad;
    const da=(a.type.len-a.type.beam)*.5, db=(b.type.len-b.type.beam)*.5;
    for(const i of [-1,0,1]) for(const j of [-1,0,1]) {
      const px=dx-i*db*Math.sin(h)+j*da*Math.sin(a.heading);
      const pz=dz-i*db*Math.cos(h)+j*da*Math.cos(a.heading);
      if (px*px+pz*pz<r*r) return true;
    }
  }
  return false;
}

export function fits(waters,b,x,z,h,others) {
  if (overlaps(b,x,z,h,others)) return false;
  const s=Math.sin(h),c=Math.cos(h);
  for (const f of [-.49,-.28,0,.28,.5]) {
    const d=f*b.type.len;
    const width=b.type.beam*(f>.4 ? .06 : f<-.4 ? .43 : .5);
    for(const side of [-1,1]) {
      if (!waters.clear(x-d*s+side*c*width,z-d*c-side*s*width,b.w,.28)) return false;
    }
  }
  return waters.clear(x,z,b.w,b.type.beam*.5);
}

// Surge, sway and yaw decay independently. An outboard still has some
// steering authority at a standstill under power. Reverse inverts the helm.
export function steer(b,dt,throttle,helm,brake,waters,others) {
  const {type}=b;
  b.moored=false;
  b.blocked=false;
  if ((b.probe-=dt)<=0) { b.probe=.45; b.flow=waters.flow(b.w,b.x,b.z); }
  const n=Math.max(1,Math.ceil(dt*60)), step=dt/n;
  for(let i=0;i<n;i++) {
    const v=b.speed;
    const thrust=throttle*type.thrust*(throttle<0 ? .58 : 1);
    const drag=type.thrust*(v<0?5.8:1)/(type.speed*type.speed);
    b.speed+=(thrust-v*Math.abs(v)*drag-v*(brake?2.45:.067))*step;
    const drive=Math.abs(v)+Math.abs(throttle)*.7;
    const rate=type.turn*clamp(drive/2.5,0,1)/(1+.055*Math.abs(v));
    const reverse=v<-.12 || (v<.12 && throttle<0);
    b.yaw=ease(b.yaw,helm*rate*(reverse?-1:1),3.1,step);
    b.drift=ease(b.drift,b.yaw*v*.26,3.8,step);
    const h=b.heading+b.yaw*step,c=Math.cos(h),s=Math.sin(h);
    const dx=(-s*b.speed+c*b.drift+b.flow.fx*.34)*step;
    const dz=(-c*b.speed-s*b.drift+b.flow.fz*.34)*step;
    if (fits(waters,b,b.x+dx,b.z+dz,h,others)) {
      b.x+=dx; b.z+=dz; b.heading=h;
    } else {
      b.blocked=true;
      if (fits(waters,b,b.x,b.z,h,others)) b.heading=h;
      b.speed*=.19; b.drift=0;
      // Reverse must be able to pull away even against the current.
      b.flow={fx:0,fz:0};
      break;
    }
  }
}

export function floatBoat(b,waters,t,dt,wind,wake=null) {
  const {x,z,heading:h,type,w}=b;
  const s=Math.sin(h),c=Math.cos(h), half=type.len*.38, side=type.beam*.42;
  const sample=(a,r)=>{
    const px=x-s*a+c*r,pz=z-c*a-s*r;
    // Average over the waterplane below. Discount the hull's own pressure
    // field but let nearby boats bob at the arrival of the diverging wave.
    const disturbed=wake?.boat && wake.boat.w===w ? wake.elevation(px,pz)*(wake.boat===b ? .18 : 1) : 0;
    return waters.wave(w,px,pz,t,wind)+disturbed;
  };
  const bow=sample(half,0), stern=sample(-half,0);
  const port=sample(0,-side), starboard=sample(0,side);
  // The mapped level can step between two shore samples. Fit the support
  // line along the entire keel so that the bow starts down the gradient
  // before the stern leaves the higher reach. Keep the wind response
  // separate: the boat follows a river slope even in a dead calm.
  let mean=waters.level(w,x,z),grade=0;
  if(!b.moored && typeof w!=='symbol') {
    const dx=type.len/6;
    for(let i=1;i<=3;i++) {
      const fore=waters.level(w,x-s*i*dx,z-c*i*dx);
      const aft=waters.level(w,x+s*i*dx,z+c*i*dx);
      mean+=fore+aft;
      grade+=i*(fore-aft);
    }
    mean/=7;
    grade=clamp(grade/(28*dx),-.20,.20);
  }
  if(b.waterline==null || Math.abs(mean-b.waterline)>1.5)b.waterline=mean;
  b.waterline=ease(b.waterline,mean,19,dt);
  b.grade=ease(b.grade??0,grade,19,dt);
  const k=Math.min(1,Math.abs(b.speed)/type.speed);
  const planing=k*k*(3-2*k);
  const lift=.25*(bow+stern+port+starboard)+.085*planing;
  const pitch=(bow-stern)/(2*half)+.076*planing*Math.sign(b.speed);
  const roll=(starboard-port)/(2*side)+clamp(b.yaw*b.speed*.029,-.19,.19);
  const n=Math.ceil(dt*60);
  for(let i=0;i<n;i++) {
    b.vy+=((lift-b.heave)*58-b.vy*10)*dt/n;
    b.heave+=b.vy*dt/n;
  }
  b.trim=ease(b.trim??0,pitch,5,dt);
  b.pitch=b.trim+b.grade;
  b.roll=ease(b.roll,roll,5.6,dt);
  b.y=b.waterline+b.heave;
  b.mesh.position.set(x,b.y,z);
  b.mesh.rotation.set(b.pitch,h,b.roll,'YXZ');
}

// Check the whole run out of a berth. A peninsula just beyond the bow
// or a second hull across the first one's path can otherwise trap it.
function launchLane(waters,b,others,reach) {
  const h=b.heading, s=Math.sin(h), c=Math.cos(h);
  for(let d=0;d<=reach;d++) {
    const x=b.x-d*s,z=b.z-d*c;
    // Allow some drift while accelerating, including between the hulls.
    if(overlaps(b,x,z,h,others,.85) || !waters.openDisc(b.w,x,z,b.type.beam*.5+.65) ||
       !fits(waters,b,x,z,h,[])) return false;
  }
  return true;
}

export function moorings(waters,bank,others,types) {
  const out=[], {x,z,nx,nz,w}=bank;
  if (!supportsBoats(w)) return out;
  const reach=14, unsuitable=new Set();
  for (const type of types) {
    const fleet=others.concat(out);
    search: for (const offset of [0,8,-8,17,-17,27,-27,38,-38]) {
      let ax=x-offset*nz,az=z+offset*nx;
      // On a curved beach, relocate the waterline at each berth. The
      // centreline of a long boat must leave room for the stern and skeg.
      if(offset) {
        let shift=0;
        while(shift>-14 && waters.at(ax+nx*shift,az+nz*shift)===w) shift--;
        while(shift<14 && waters.at(ax+nx*shift,az+nz*shift)!==w) shift++;
        if(Math.abs(shift)>=14) continue;
        ax+=nx*shift; az+=nz*shift;
      }
      for (const d of bank.beach?[5.8,8,11]:[2.5,3.35,4.4,6.1,8.5]) {
        const key=offset*100+d;
        if (unsuitable.has(key)) continue;
        const px=ax+d*nx,pz=az+d*nz;
        if(!waters.world.terrain.ready(px,pz) || waters.at(px,pz)!==w) continue;
        if (waters.at(px-nx*(d+1),pz-nz*(d+1))===w) continue;
        if (waters.deck(px,pz,Infinity)) continue;
        if (fleet.some(o=>Math.hypot(o.x-px,o.z-pz)<(o.type.len+type.len)/2+1.4)) continue;
        if (!roomToSail(waters,w,px,pz)) { unsuitable.add(key); continue; }
        for(const angle of [.64,1.08,1.55,2.1,2.52,.34]) {
          const b=craft(type,w,px,pz,Math.atan2(nz,-nx)+angle);
          if(!launchLane(waters,b,fleet,reach)) continue;
          if(out.some(o=>!launchLane(waters,o,[b],o.runout))) continue;
          b.runout=reach;
          out.push(b);
          break search;
        }
      }
    }
  }
  return out;
}

// Pick a real channel near the player, then start a little upstream.
// A still pond has no directed axis, so it never gets passing traffic.
export function passingBoat(waters,bank,others,type,reverse) {
  const {x,z,nx,nz,w}=bank;
  if (!supportsBoats(w,true)) return null;
  for (const d of [26,16,42,10,64]) {
    const px=x+nx*d,pz=z+nz*d;
    if(waters.at(px,pz)!==w) continue;
    const f=waters.flow(w,px,pz,true);
    if(!f.fx && !f.fz) continue;
    const sign=reverse?-1:1;
    const h=Math.atan2(-sign*f.fx,-sign*f.fz);
    for(const l of [139,103,72,48]) {
      const ax=(f.cx??px)-sign*f.fx*l, az=(f.cz??pz)-sign*f.fz*l;
      const b=craft(type,w,ax,az,h);
      if(!roomToSail(waters,w,ax,az,true) || !launchLane(waters,b,others,16)) continue;
      b.ai=sign; b.moored=false; b.speed=3.9; b.life=0; b.stuck=0; b.turn=0;
      return b;
    }
  }
  return null;
}

export function pilot(b,dt,waters,others,swimmer) {
  b.life+=dt;
  // Look-ahead samples alone can miss someone between them. Cut the
  // throttle immediately inside the bow's stopping distance and hold
  // position against the current until the swimmer is clear.
  if(swimmer) {
    const dx=swimmer.x-b.x,dz=swimmer.z-b.z;
    const along=-dx*Math.sin(b.heading)-dz*Math.cos(b.heading);
    const across=dx*Math.cos(b.heading)-dz*Math.sin(b.heading);
    const gap=along-b.type.len*.5-.55;
    if(along>0 && gap<3.6 && Math.abs(across)<b.type.beam*.5+1.1) {
      b.stop=true; b.turn=0; b.think=0; b.stuck=0;
      b.speed=clamp(b.speed,0,Math.max(0,gap)*1.75);
      b.speed*=Math.exp(-dt*3);
      b.flow={fx:0,fz:0}; b.probe=.12;
      if(b.speed>.03) steer(b,dt,0,0,true,waters,others);
      else b.speed=0;
      return;
    }
  }
  if ((b.think=(b.think??0)-dt)<=0) {
    b.think=.21;
    const f=waters.flow(b.w,b.x,b.z);
    const dx=b.ai*f.fx+clamp(((f.cx??b.x)-b.x)/22,-.65,.65);
    const dz=b.ai*f.fz+clamp(((f.cz??b.z)-b.z)/22,-.65,.65);
    const h=dx||dz?Math.atan2(-dx,-dz):b.heading;
    b.stop=true;
    for (const offset of [0,.28,-.28,.6,-.6,1,-1,1.42,-1.42,2.2,-2.2]) {
      const a=h+offset,s=Math.sin(a),c=Math.cos(a);
      const clear=[4,9,16].every(r=> {
        const x=b.x-s*r,z=b.z-c*r;
        if (swimmer && Math.hypot(x-swimmer.x,z-swimmer.z)<4) return false;
        return fits(waters,b,x,z,a,others);
      });
      if (!clear) continue;
      b.turn=clamp(wrap(a-b.heading)*2,-1,1); b.stop=false; break;
    }
  }
  const target=b.stop?0:4.7-1.6*Math.abs(b.turn);
  steer(b,dt,clamp((target-b.speed)*.58,-.65,.82),b.turn,b.stop,waters,others);
  b.stuck=b.blocked || b.speed<.45 ? b.stuck+dt : 0;
}
