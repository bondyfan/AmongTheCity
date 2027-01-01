import { Quaternion, Vector3 } from 'three';
import { sfxAt } from '../audio.js';
import { hullPushOut } from '../carhull.js';
import { ANIMALS } from '../wildlife/species.js';
import { clearGround } from '../wildlife/habitat.js';
import { fold } from './carry-pose.js';
import { pose, rig } from './cargo-space.js';
import { locate } from './trunk-cargo.js';

const {sin,cos,hypot,abs,max,min}=Math;
const gravity=9.81, up=new Vector3(0,1,0);
const spin=new Quaternion(), offset=new Vector3();

// Inertial velocity at the contact patch. A change in the car's world
// velocity includes the tyre model's turn, brake and collision impulses.
function support(car,e) {
  const c=cos(car.heading),s=sin(car.heading);
  const x=(car._lat||0)+(car.yaw||0)*e.z;
  const z=-(car.speed||0)-(car.yaw||0)*e.x;
  return {x:c*x+s*z,z:c*z-s*x};
}

// Integrate each axis up to the nearest wall or neighbouring load. The
// lowered tailgate extends the floor by the height of the panel.
function slideBed(e,list,open,v,h) {
  const {front,back,half,rim,floor}=e.space;
  for(const axis of ['x','z']) {
    const across=axis==='x';
    const radius=(across?e.w:e.d)*.5;
    let lo=(across?-half:front)+radius;
    let hi=(across?half:open?Infinity:back)-radius;
    for(const other of list) {
      if(other===e || other.space.zone!=='bed') continue;
      const gap=across ? Math.abs(e.z-other.z)-(e.d+other.d)*.5
        : Math.abs(e.x-other.x)-(e.w+other.w)*.5;
      if(gap>=-1e-6) continue;
      const width=radius+(across?other.w:other.d)*.5;
      if(e[axis]<other[axis]) hi=min(hi,other[axis]-width);
      else lo=max(lo,other[axis]+width);
    }
    const next=e[axis]+v[axis]*h;
    e[axis]=max(lo,min(hi,next));
    if(e[axis]!==next) v[axis]*=-.16;
  }
  // The antlers project beyond the panel well before the torso tips.
  const supportZ=e.overGate ? e.z+e.shape.center.z-e.animal.root.children[0].position.z*e.animal.scale : e.z;
  return open && supportZ>(e.space.gateEnd ?? back+rim-floor);
}

function overEdge(e) {
  const p=e.animal.root.children[0].position;
  const x=e.x+p.x*e.animal.scale-e.shape.center.x;
  const z=e.z+p.z*e.animal.scale-e.shape.center.z;
  return abs(x)>e.space.half || z<e.space.front || z>e.space.back;
}

export function slideCargo(car,e,dt,list,open) {
  if(e.bag || (e.space.zone!=='roof' && e.space.zone!=='bed') || dt<=0) return;
  const base=support(car,e), prev=e.slide??base;
  const dx=prev.x-base.x,dz=prev.z-base.z,c=cos(car.heading),s=sin(car.heading);
  const v={x:dx*c-dz*s,z:dx*s+dz*c};
  const body=car.mesh.userData.body;
  const tilt=body.userData?.bedTilt;
  const bed=tilt?.active ? tilt : body.rotation;
  const pitch=(car._gp||0)+bed.x;
  const roll=(car._gr||0)+bed.z;
  const normal=max(0,gravity*cos(roll)*cos(pitch));
  const n=Math.ceil(min(dt,.25)*90), h=min(dt,.25)/n;
  const ax=-gravity*sin(roll),az=gravity*sin(pitch);
  // A long load straddling the hinge can break free on a hard launch.
  const grip=e.overGate ? .25 : .45;
  if(!prev.moving && hypot(v.x+ax*h*n,v.z+az*h*n)<=normal*grip*h*n) {
    e.slide=base;
    return;
  }
  let gone=false;
  for(let i=0;i<n;i++) {
    v.x+=ax*h;
    v.z+=az*h;
    const speed=hypot(v.x,v.z);
    if(!speed) break;
    const friction=max(0,1-normal*(e.overGate ? .18 : .29)*h/speed);
    v.x*=friction;
    v.z*=friction;
    if(e.space.zone==='bed') gone=slideBed(e,list,open,v,h);
    else {
      e.x+=v.x*h;
      e.z+=v.z*h;
      gone=overEdge(e);
    }
    if(gone) break;
  }
  e.slide={x:base.x+c*v.x+s*v.z,z:base.z+c*v.z-s*v.x,moving:hypot(v.x,v.z)>.002};
  if(e.slide.moving || prev.moving) locate(e);
  if(gone) return {vx:e.slide.x,vz:e.slide.z,vy:car._vy||0,
    spin:new Vector3(v.z,car.yaw||.38,-v.x).clampLength(1.7,6)};
}

function position(f) {
  const {root,scale}=f.a;
  root.position.copy(f.center).sub(offset.copy(root.children[0].position)
    .multiplyScalar(scale).applyQuaternion(root.quaternion));
}

// A short-lived rigid torso with a compliant contact: integrate at most
// 1/100 s per step, then damp the bounce and roll into the resting pose.
export function createFalls(scene,world,land) {
  const flights=new Set();
  function launch(e,car,velocity) {
    const a=e.animal, {root,scale,species}=a;
    const center=root.children[0].getWorldPosition(new Vector3());
    scene.attach(root);
    root.scale.setScalar(scale);
    root.visible=true;
    const radius=ANIMALS[species].width*scale*.5;
    const omega=velocity.spin.applyAxisAngle(up,car.heading);
    flights.add({...velocity,a,center,radius,base:car.y,track:{x:car.x,y:car.y,z:car.z},
      omega:omega.length(),axis:omega.normalize(),roll:0});
    a.rest=false;
  }

  function tick(f,h,cars) {
    const {a,center:p,radius:r}=f, {root}=a;
    const x=p.x+f.vx*h,z=p.z+f.vz*h;
    const y=world.surfaceY(x,z,max(f.base,p.y-r),f.track).y;
    if(y<=p.y+.15 && (!world.city || clearGround(world,x,z,y,r*.6))) {
      p.x=x;p.z=z;f.base=y;
    } else {f.vx*=-.18;f.vz*=-.18;}
    f.vy-=gravity*h;
    p.y+=f.vy*h;
    root.quaternion.premultiply(spin.setFromAxisAngle(f.axis,f.omega*h));
    if(p.y<=f.base+r+.48) {
      for(const car of cars) {
        if(abs(car.y-f.base)>1 || abs(car.x-p.x)>10 || abs(car.z-p.z)>10) continue;
        hullPushOut(p,r,car);
      }
    }
    if(p.y<=f.base+r) {
      if(!f.hit) {
        sfxAt('body_fall',.5,p.x,p.z,48,.08,1.04/a.scale);
        const dir=offset.set(0,0,1).applyQuaternion(root.quaternion);
        f.heading=Math.atan2(dir.x,dir.z);
        f.end=new Quaternion().setFromAxisAngle(up,f.heading);
        f.bones=rig(a).skeleton.bones;
        const from=pose(a);
        fold(a);
        f.rest=pose(a);
        f.bones.forEach((b,i)=>b.quaternion.copy(from[i]));
        f.hit=true;
      }
      p.y=f.base+r;
      f.vy=f.vy< -2.5 ? -f.vy*.17 : 0;
      const damp=Math.exp(-h*6.6);
      f.vx*=damp;f.vz*=damp;f.omega*=damp;
      f.roll+=h;
      const settle=1-Math.exp(-h*9);
      root.quaternion.slerp(f.end,settle);
      f.bones.forEach((b,i)=>b.quaternion.slerp(f.rest[i],settle));
      if(f.roll>.65 && hypot(f.vx,f.vz)<.05) {
        const shift=ANIMALS[a.species].shoulder*a.scale*.186;
        const x=p.x-shift*cos(f.heading),z=p.z+shift*sin(f.heading);
        a.rest=true;
        land(a,{x,z,y:world.surfaceY(x,z,f.base).y,heading:f.heading});
        flights.delete(f);
        return;
      }
    }
    position(f);
  }

  function step(dt,cars) {
    for(const f of flights) {
      const n=Math.ceil(min(dt,.35)*100);
      for(let i=0;i<n && flights.has(f);i++) tick(f,min(dt,.35)/n,cars);
    }
  }
  function dispose(herd) {
    for(const f of flights) herd.release(f.a);
    flights.clear();
  }
  return {launch,step,dispose};
}
