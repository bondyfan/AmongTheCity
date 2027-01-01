import { Euler, Quaternion, Vector3 } from 'three';
import { rig } from './cargo-space.js';

const {sin,cos,min,max,abs}=Math;
const clamp=(v,n)=>max(-n,min(n,v));
const rotation=new Euler(0,0,0,'YXZ');
const lever=new Vector3(), point=new Vector3(), hit=new Vector3(), normal=new Vector3();
const torque=new Vector3(), angular=new Vector3(), tmp=new Quaternion();
const xAxis=new Vector3(1,0,0),zAxis=new Vector3(0,0,1);

// Reduce the actual skin to lower contact points in the folded frame.
// Keeping the ears and the tips of the tines matters: a sphere at the
// skull alone would let the rack go straight through the windscreen.
function contacts(mesh,scale,orientation,hinge,arm) {
  const pos=new Vector3(), cells=new Map();
  const {skinIndex,skinWeight}=mesh.geometry.attributes;
  for(let i=0;i<skinIndex.count;i++) {
    const id=skinWeight.getX(i)>=.5 ? skinIndex.getX(i) : skinIndex.getY(i);
    if(id!==1 && id!==2 && id!==4 && id!==5) continue;
    mesh.getVertexPosition(i,pos).multiplyScalar(scale).applyQuaternion(orientation).sub(hinge);
    const head=id!==1;
    if(head) pos.sub(arm);
    const key=(head?1000000:0)+Math.round(pos.x*18)*1024+Math.round(pos.z*18);
    const old=cells.get(key);
    if(!old || old.p.y>pos.y) cells.set(key,{head,p:pos.clone()});
  }
  return [...cells.values()];
}

function init(e) {
  const {root,scale}=e.animal, mesh=rig(e.animal), bones=mesh.skeleton.bones;
  const [chest,neck,head]=bones, base=root.quaternion.clone().multiply(chest.quaternion);
  const upper=base.clone().multiply(neck.quaternion);
  const hinge=chest.position.clone().applyQuaternion(root.quaternion).multiplyScalar(scale);
  hinge.addScaledVector(lever.copy(neck.position).applyQuaternion(base),scale);
  const arm=head.position.clone().applyQuaternion(upper).multiplyScalar(scale);
  root.updateMatrixWorld(true);
  return {bones,upper,lower:upper.clone().multiply(head.quaternion),
    inverse:base.clone().invert(),hinge,arm,points:contacts(mesh,scale,root.quaternion,hinge,arm),
    limits:e.overGate?bedLimits:roofLimits,
    neck:new Quaternion(),head:new Quaternion(),offset:new Vector3(),origin:new Vector3(),
    angle:new Float64Array(8),speed:new Float64Array(8),force:new Vector3(),idle:0};
}

// Velocity at the neck includes yaw and the actual suspension springs.
// Differentiate in world space so a constant-speed turn still loads the joints.
function load(s,car,e,dt) {
  const c=cos(car.heading), sn=sin(car.heading), b=car.mesh.userData.body;
  const pitch=(car._gp||0)+b.rotation.x, roll=(car._gr||0)+b.rotation.z;
  const {x,y,z}=s.origin, yaw=car.yaw||0;
  const pv=car._bPitchV||0, rv=car._bRollV||0;
  const side=yaw*z-rv*y, back=pv*y-yaw*x;
  const sliding=e.slide?.moving;
  const vx=sliding ? e.slide.x : c*(car._lat||0)-sn*(car.speed||0);
  const vz=sliding ? e.slide.z : -sn*(car._lat||0)-c*(car.speed||0);
  const dx=vx+c*side+sn*back, dz=vz+c*back-sn*side;
  const dy=(car._vy||0)+(car._heaveV||0)+rv*x-pv*z;
  const k=s.prev && dt<.25 ? 1/max(.005,dt) : 0;
  const ax=((s.vx??dx)-dx)*k, az=((s.vz??dz)-dz)*k;
  // A short suspension rebound can unload the head completely. Preserve
  // that impulse before the next compression presses it against the glass.
  const g=clamp(9.81+(dy-(s.vy??dy))*k,e.overGate ? 42 : 78);
  s.vx=dx;s.vy=dy;s.vz=dz;s.prev=true;
  const fx=clamp(c*ax-sn*az-g*sin(roll),32);
  const fy=-g*cos(roll)*cos(pitch);
  const fz=clamp(sn*ax+c*az+g*sin(pitch),32);
  if(abs(s.force.x-fx)+abs(s.force.y-fy)+abs(s.force.z-fz)>.01 || sliding) s.idle=0;
  s.force.set(fx,fy,fz);
}

function frames(s) {
  const a=s.angle;
  s.neck.setFromEuler(rotation.set(a[0],a[1],0));
  s.head.setFromEuler(rotation.set(a[2],a[3],a[4]));
  s.offset.copy(s.arm).applyQuaternion(s.neck);
}

// Angular Jacobian for a point carried by the pitch, yaw and roll axes.
// Correct both penetration and inward normal velocity. The skull can roll
// on a tine without lifting the strapped rib cage or shortening the neck.
const jac=new Float64Array(5);
const mobility=[1,1,2.7,2.7,3.8];
// Allow pitch down the glass, but keep the rack away from the straps
// in a turn and the free hooves out of the webbing when braking.
const roofLimits=[.79,.19,.81,.23,.32,.13,.14,.23];
// The pickup carries the stag facing aft with its jaw already folded
// against the lowered panel. The sides allow only a small lateral swing.
const bedLimits=[.16,.11,.21,.17,.19,.12,.12,.12];
function contact(s,space) {
  const {limits}=s;
  const top=space.topAt;
  let deepest=.00005, skull=false;
  for(const sample of s.points) {
    if(sample.head) point.copy(sample.p).applyQuaternion(s.head).add(s.offset);
    else point.copy(sample.p).applyQuaternion(s.neck);
    point.add(s.origin);
    if(point.y>s.origin.y || point.z<space.nose) continue;
    if(!top && point.z>space.gateEnd) continue;
    const depth=(top?top(point.z,point.x):space.floor)+.013-point.y;
    if(depth>deepest) {
      deepest=depth;
      hit.copy(point);
      skull=sample.head;
    }
  }
  if(deepest<.0001) return false;
  const {x,z}=hit, a=s.angle,v=s.speed;
  if(top) normal.set(clamp((top(z,x-.015)-top(z,x+.015))/.03,1.8),1,
    clamp((top(z-.015,x)-top(z+.015,x))/.03,1.8));
  else normal.set(0,1,0);
  lever.subVectors(hit,s.origin);
  if(skull) {
    lever.sub(s.offset);
    torque.crossVectors(lever,normal);
    jac[2]=torque.x*cos(a[3])-torque.z*sin(a[3]);
    jac[3]=torque.y;
    jac[4]=torque.dot(angular.copy(zAxis).applyQuaternion(s.head));
    lever.copy(s.offset);
  } else jac[2]=jac[3]=jac[4]=0;
  torque.crossVectors(lever,normal);
  jac[0]=torque.x*cos(a[1])-torque.z*sin(a[1]);
  jac[1]=torque.y;
  let sum=.00001,inward=0;
  for(let i=0;i<5;i++) {
    if(a[i]*Math.sign(jac[i])>=limits[i]) jac[i]=0;
    sum+=jac[i]*jac[i]*mobility[i];
    inward+=jac[i]*v[i];
  }
  for(let i=0;i<5;i++) {
    const factor=jac[i]*mobility[i]/sum;
    a[i]=clamp(a[i]+clamp(factor*deepest,.13),limits[i]);
    v[i]-=factor*min(0,inward);
  }
  return true;
}

function integrate(s,h) {
  const {limits}=s;
  const a=s.angle,v=s.speed,f=s.force,r=s.offset;
  // Two coupled links. The effective centre of mass of the muzzle is
  // offset from the skull joint, so gravity also tips the face down.
  const k=1/r.lengthSq();
  torque.crossVectors(r,f).multiplyScalar(k);
  lever.set(0,-.065,-.145).applyQuaternion(s.lower).applyQuaternion(s.head);
  angular.crossVectors(lever,f).multiplyScalar(5.3);
  const bend=17*(a[2]-a[0])+2.4*(v[2]-v[0]);
  const swing=22*(a[3]-a[1])+2.7*(v[3]-v[1]);
  v[0]+=h*(torque.x*cos(a[1])-torque.z*sin(a[1])-9*a[0]-3.4*v[0]+bend*.21);
  v[1]+=h*(torque.y-24*a[1]-4.9*v[1]+swing*.21);
  v[2]+=h*(angular.x-bend-2.8*v[2]);
  v[3]+=h*(angular.y-swing-2.5*v[3]);
  v[4]+=h*(angular.z-13*a[4]-4.3*v[4]);
  // The upper forefoot and hind foot can fold at the lower joints.
  // Leave the flank and the two legs against the car in contact.
  v[5]+=h*(1.55*f.z+.6*f.x-54*a[5]-6*v[5]);
  v[6]+=h*(-1.25*f.z+.75*f.x-42*a[6]-5*v[6]);
  v[7]+=h*(.88*f.x-.6*(f.y+9.81)-66*a[7]-6.2*v[7]);
  for(let i=0;i<a.length;i++) {
    a[i]+=v[i]*h;
    if(abs(a[i])>=limits[i]) {a[i]=clamp(a[i],limits[i]);v[i]*=-.12;}
  }
  frames(s);
}

function pose(s,rest) {
  // Convert the two absolute deflections back to parent-local rotations.
  const b=s.bones,a=s.angle;
  tmp.copy(s.neck).multiply(s.upper);
  b[1].quaternion.copy(s.inverse).multiply(tmp);
  b[2].quaternion.copy(tmp.invert()).multiply(s.head).multiply(s.lower);
  for(const i of [8,14]) b[i].quaternion.copy(rest[i])
    .multiply(tmp.setFromAxisAngle(xAxis,a[i===8?5:6]));
  b[3].quaternion.copy(rest[3]).multiply(tmp.setFromAxisAngle(zAxis,a[7]));
}

export function settleStag(car,e,dt) {
  if((e.space.zone!=='roof' && !e.overGate) || e.animal.species!=='stag' || !(dt>0)) return;
  const s=e.joints??=init(e);
  s.origin.addVectors(e.animal.root.position,s.hinge);
  load(s,car,e,dt);
  if(s.idle>.35) return;
  const steps=Math.ceil(min(dt,.15)*120), h=min(dt,.15)/steps;
  frames(s);
  for(let j=0;j<steps;j++) {
    integrate(s,h);
    for(let i=0;i<4 && contact(s,e.space);i++) frames(s);
  }
  pose(s,e.shape.angles);
  let speed=0;
  for(const n of s.speed) speed=max(speed,abs(n));
  s.idle=speed<.005 ? s.idle+dt : 0;
}
