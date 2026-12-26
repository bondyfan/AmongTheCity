import * as T from 'three';
import { distance } from './fire-service-route.js';

const gravity=9.81, speed=24;
const up=new T.Vector3(0,1,0);
const piece=new T.Object3D(), point=new T.Vector3(), last=new T.Vector3();
const axis=new T.Vector3(),guide=new T.Vector3(),ground=new T.Vector3(),back=new T.Vector3();

export function focus(f) {
  return new T.Vector3(f.x,Math.max(f.groundY+.35,f.y),f.z);
}

// Low ballistic solution. Writing the smaller quadratic root this way
// avoids subtracting two almost equal numbers for short lines.
export function stream(from,to) {
  const d=distance(from,to), h=to.y-from.y;
  const v=speed*speed-gravity*h, r2=d*d+h*h;
  const disc=v*v-gravity*gravity*r2;
  if (disc<0 || d<.5 || d>32) return null;
  const flight=Math.sqrt(2*r2/(v+Math.sqrt(disc)));
  return {from,to,flight,lift:.5*gravity*flight*flight};
}

function along(ray,k,out) {
  out.lerpVectors(ray.from,ray.to,k);
  out.y+=ray.lift*k*(1-k);
  return out;
}

// Clip the *same* arc that is drawn. An intervening building cannot be
// suppressed by aiming through it, nor does spray hitting it count as a hit.
export function contact(world,ray,f) {
  if (!world) return 1;
  const n=Math.ceil(ray.flight*speed/.42);
  for (let i=1;i<=n;i++) {
    const k=i/n;
    const {x,y,z}=along(ray,k,point);
    const house=world.buildingHitAt?.(x,y,z);
    if (house || world.solidAt?.(x,y,z) || y<(world.terrain?.heightAt?.(x,z) ?? -Infinity)) {
      if (house && house._id!==f.buildingId) return -k;
      return point.distanceTo(ray.to)<=Math.max(.5,f.radius*.8) ? k : -k;
    }
  }
  return 1;
}

function bundle(root,name,count,color,opacity,type) {
  const mesh=new T.InstancedMesh(type ?? new T.CylinderGeometry(1,1,1,7,1,true),
    new T.MeshStandardMaterial({color,roughness:.48,transparent:opacity<1,
      emissive:opacity<1 ? 0x254557 : 0,opacity,depthWrite:opacity===1}),count);
  mesh.name=name;
  mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
  mesh.frustumCulled=false;
  mesh.count=0;
  root.add(mesh);
  return mesh;
}

function segment(mesh,a,b,r) {
  const len=axis.subVectors(b,a).length();
  if (len<.0001) return;
  piece.position.lerpVectors(a,b,.5);
  piece.quaternion.setFromUnitVectors(up,axis.multiplyScalar(1/len));
  piece.scale.set(r,len+.006,r);
  piece.updateMatrix();
  mesh.setMatrixAt(mesh.count++,piece.matrix);
}

export function makeWater(root) {
  const hose=bundle(root,'HZS hose',72,0xd4ac62,1);
  const jet=bundle(root,'HZS stream',32,0xc0eaff,.76);
  const drops=bundle(root,'HZS spray',52,0xe0f3ff,.66,new T.OctahedronGeometry(1));
  let elapsed=0,travel=0;

  function lay(connection,path,progress,grip,body) {
    hose.count=0;
    last.copy(connection);
    const dx=Math.cos(body.rotation.y),dz=-Math.sin(body.rotation.y);
    for (const p of path) {
      if (p.s>progress-.96) break;
      const bow=.11*Math.sin(p.s*1.35);
      point.set(p.x+bow*dx,p.y+.043,p.z+bow*dz);
      segment(hose,last,point,.038);
      last.copy(point);
    }
    // Carry the rising section outside the hip and under the elbow.
    // The local guide follows the stance, even while recoiling the line.
    ground.copy(last);
    back.set(.43,.58,.35).applyMatrix4(body.matrixWorld);
    guide.set(.33,grip.y-body.position.y-.04,-.23).applyMatrix4(body.matrixWorld);
    for (let i=1;i<=9;i++) {
      const t=i/9,k=1-t;
      point.copy(ground).multiplyScalar(k*k*k).addScaledVector(back,3*k*k*t)
        .addScaledVector(guide,3*k*t*t).addScaledVector(grip,t*t*t);
      segment(hose,last,point,.037);
      last.copy(point);
    }
    hose.instanceMatrix.needsUpdate=true;
    hose.visible=true;
  }

  function flow(dt,ray,hit,f) {
    jet.count=drops.count=0;
    jet.visible=drops.visible=!!ray;
    if (!ray) { elapsed=travel=0; return; }
    elapsed+=dt;
    const end=Math.abs(hit);
    // When a blocking surface disappears, the front has to travel the
    // remaining distance from the old contact point.
    const impact=travel+dt-end*ray.flight;
    travel=Math.min(travel+dt,end*ray.flight);
    const visibleEnd=travel/ray.flight;
    last.copy(ray.from);
    for (let i=1;i<=32;i++) {
      const t=visibleEnd*i/32;
      along(ray,t,point);
      segment(jet,last,point,.026+.034*t*t+.004*Math.sin(52*t-elapsed*39));
      last.copy(point);
    }
    const count=impact>=0 ? 52 : 24;
    for (let i=0;i<count;i++) {
      const splash=i>=24, phase=(elapsed*(splash ? 2.8 : 1/ray.flight)+i*.618034)%1;
      const t=splash ? end : visibleEnd*phase;
      along(ray,t,point);
      const a=i*2.4+elapsed*1.6;
      const scatter=splash ? phase*.76 : t*t*(.07+.13*Math.abs(Math.sin(i)));
      point.x+=Math.cos(a)*scatter;
      point.z+=Math.sin(a)*scatter;
      point.y+=splash ? phase*(1.16-1.6*phase) : Math.sin(a*3)*scatter;
      const size=splash ? .092*(1-phase)+.012 : .021+.02*t;
      piece.position.copy(point);
      piece.quaternion.identity();
      piece.scale.set(size,size*1.6,size);
      piece.updateMatrix();
      drops.setMatrixAt(drops.count++,piece.matrix);
    }
    jet.instanceMatrix.needsUpdate=drops.instanceMatrix.needsUpdate=true;
    // Integrate only the fraction of this step after first contact.
    if (hit>0 && impact>0 && f?.intensity>0 && f.phase!=='out')
      f.suppress(.125*Math.min(dt,impact));
  }
  return {lay,flow,hide(){ hose.visible=false; flow(0,null); }};
}
