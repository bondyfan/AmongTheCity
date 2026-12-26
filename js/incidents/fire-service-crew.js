import * as T from 'three';
import { bodyDims, BONE } from '../bodyshape.js';
import { buildJoints } from '../bodyjoints.js';
import { BodyMesh } from '../bodymesh.js';
import { buildBody } from '../bodybuild.js';
import { buildHead } from '../bodyhead.js';
import { pickOutfit, seededRnd } from '../wardrobe.js';
import { makeGait } from '../gait.js';
import { bodyGap } from '../traffic-clearance.js';
import { distance } from './fire-service-route.js';
import { makeWater, contact, focus, stream } from './fire-service-water.js';

const clamp=k=>Math.min(1,Math.max(0,k));
const ease=t=>{ const k=clamp(t); return k*k*(3-2*k); };
const navy=0x1e2835, rubber=0x161b22, lime=0xeaff45, silver=0xdde8e9;
const forward=new T.Vector3(0,0,-1);
const reach=new T.Vector3();

function firefighter(parent,i) {
  const d=bodyDims('m30',1.78), m=new BodyMesh(), o=pickOutfit('m30',seededRnd(713+i),{
    top:'jacket',open:false,bottom:'trousers',shoes:'boot',shoeColor:rubber,
    jacket:navy,pants:navy,bag:null,hairStyle:'crop',hat:null,glasses:false
  });
  buildBody(m,d,o);
  buildHead(m,d,o,{});
  function stripe(x,y,rx,rz,b) {
    m.tube([[-.034,lime],[-.015,lime],[.015,silver],[.034,lime]].map(([dy,c])=>
      ({x,y:y+dy,rx,rz,c,c2:dy===-.015 ? silver : lime,b})),{segs:12});
  }
  stripe(0,1.008,.19,.139,BONE.torso);
  stripe(0,1.338,.193,.146,BONE.chest);
  for (const s of [-1,1]) {
    const x=(d.shoulderX+.004)*s;
    stripe(d.hipX*s,.318,.08,.08,s<0?BONE.kneeL:BONE.kneeR);
    stripe(x,1.258,.077,.077,s<0?BONE.armL:BONE.armR);
    stripe(x,1.012,.068,.068,s<0?BONE.elbowL:BONE.elbowR);
    m.blob(x,.822,-.005,.046,.11,.057,rubber,s<0?BONE.handL:BONE.handR);
    m.blob(.08*s,1.28,.129,.054,.224,.036,rubber,BONE.chest);
  }
  // Helmet shell, brow, face mask and a compressed-air bottle on the harness.
  const shell=i ? 0xf0f0d7 : 0xe7ee52;
  m.tube([[1.655,.12,rubber],[1.68,.125,shell],[1.748,.124,shell],[1.81,.086,shell],
    [1.836,0,shell]].map(([y,rx,c])=>({y,rx,rz:rx*1.14,c,b:BONE.head})),{segs:14});
  m.blob(0,1.686,-.069,.137,.018,.12,shell,BONE.head,{segs:12});
  m.blob(0,1.612,-.077,.104,.082,.057,rubber,BONE.head);
  m.blob(0,1.634,-.099,.089,.048,.045,0x546779,BONE.head,{segs:10});
  m.blob(0,1.569,-.124,.043,.039,.037,0x30363c,BONE.head);
  m.tube([[1.016,0,rubber],[1.04,.061,rubber],[1.09,.078,0xcacccd],
    [1.24,.078,rubber],[1.27,.078,0xcacccd],[1.443,.077,0xcacccd],[1.49,0,lime]]
    .map(([y,rx,c])=>({z:.205,y,rx,c,b:BONE.chest})),{segs:10});
  const group=new T.Group(),body=new T.Group();
  group.name=i ? 'HZS pump operator' : 'HZS nozzle operator';
  group.visible=false;
  group.add(body);
  const {J,bones}=buildJoints(d,group,body);
  group.updateMatrixWorld(true);
  const mesh=new T.SkinnedMesh(m.build(),new T.MeshStandardMaterial({vertexColors:true,roughness:.72}));
  mesh.bind(new T.Skeleton(bones),new T.Matrix4());
  mesh.boundingSphere=new T.Sphere(new T.Vector3(0,1,0),1.4);
  mesh.castShadow=true;
  group.add(mesh);
  parent.add(group);
  const gait=makeGait(J,d,{seed:.3+i*.3});
  let stride=0,placed=false;
  function pose(p,face,dt,hold,aim,inspect) {
    const step=placed ? distance(group.position,p) : 0;
    const h=step>.002 ? Math.atan2(group.position.x-p.x,group.position.z-p.z) : face;
    const angle=h-group.rotation.y;
    group.rotation.y=placed ? group.rotation.y+Math.atan2(Math.sin(angle),Math.cos(angle))*Math.min(1,dt*11) : h;
    group.position.copy(p);
    placed=true;
    const speed=step/dt;
    stride+=1.6*step;
    gait.walk(stride,clamp(speed/1.5),0,speed);
    if (!hold) return;
    J.torso.rotation.x-=.17;
    J.head.rotation.set(.16+aim*.5,inspect,0);
    J.armL.rotation.set(.89+aim*.59,0,-.34);
    J.armR.rotation.set(.56+aim*.59,0,.48);
    J.elbowL.rotation.x=.61+aim*.29;
    J.elbowR.rotation.x=1.45+aim*.29;
    if (!i && speed<.1) {
      J.legL.rotation.x+=.31;
      J.legR.rotation.x-=.17;
      J.kneeL.rotation.x-=.29;
      J.body.position.y-=.03;
    }
  }
  function grip(out) {
    group.updateMatrixWorld(true);
    out.set(0,-.072,0).applyMatrix4(J.handL.matrixWorld);
    reach.set(0,-.072,0).applyMatrix4(J.handR.matrixWorld);
    return out.lerp(reach,.5);
  }
  return {group,pose,grip};
}

function local(p,x,z) {
  const c=Math.cos(p.heading),s=Math.sin(p.heading);
  return new T.Vector3(p.x+c*x+s*z,p.y,p.z-s*x+c*z);
}

function ground(ctx,p) {
  p.y=ctx.world?.walkY?.(p.x,p.z) ?? ctx.peds?.groundAt?.(p.x,p.z) ??
    ctx.world?.heightAt?.(p.x,p.z,p.y,.65) ?? p.y;
  return p;
}

function blocked(ctx,p) {
  if (ctx.world?.buildingHitAt?.(p.x,p.y+.9,p.z) || ctx.world?.solidAt?.(p.x,p.y+.9,p.z)) return true;
  for (const c of ctx.vehicles?.cars ?? []) {
    if (Math.abs(c.speed)>1 || Math.abs(c.y-p.y)>2 || distance(c,p)>10) continue;
    if (bodyGap(p.x,p.z,0,.68,.68,c.x,c.z,c.heading ?? 0,c.len ?? 4.7,c.wid ?? 1.9)<0) return true;
  }
  return false;
}

// Check door access and lay out a walkable attack line before committing
// the truck. Keep the line on the fire side of the cab, clear of the wheels.
export function deployment(ctx,p,f) {
  const target=focus(f);
  const side=Math.sign((f.x-p.x)*Math.cos(p.heading)-(f.z-p.z)*Math.sin(p.heading)) || 1;
  for (let z=-3.25;z<=1;z+=.5) {
    const foot=ground(ctx,local(p,side*2.45,z));
    if (Math.abs(foot.y-p.y)>1.05 || blocked(ctx,foot)) return null;
  }
  const connection=local(p,side*1.34,.68);
  connection.y+=.9;
  const start=ground(ctx,local(p,side*2.15,.88)),d=distance(start,f);
  const path=[];
  const walk=Math.min(36,d-Math.max(f.radius+1.9,6.6));
  if (walk<1.4) return null;
  const n=Math.ceil(walk/.65);
  for (let i=0;i<=n;i++) {
    const k=walk*i/n/d;
    const foot=ground(ctx,new T.Vector3(start.x+(f.x-start.x)*k,start.y,start.z+(f.z-start.z)*k));
    if (blocked(ctx,foot) || i && Math.abs(foot.y-path.at(-1).y)>.58) break;
    if (bodyGap(foot.x,foot.z,0,.72,.72,p.x,p.z,p.heading,8.2,2.52)<0) break;
    foot.s=walk*i/n;
    path.push(foot);
  }
  const end=path.at(-1);
  if (!end || end.s<1.2) return null;
  const ray=stream(end.clone().add(new T.Vector3(0,1.2,0)),target);
  if (!ray || contact(ctx.world,ray,f)<0) return null;
  return {side,connection,target,path,length:end.s};
}

function nozzle(parent) {
  const root=new T.Group();
  for (const [z,r,len,color] of [[0,.047,.43,0x49525b],[-.201,.066,.12,0xc43221],
    [-.284,.061,.092,rubber],[.216,.056,.075,silver]]) {
    const part=new T.Mesh(new T.CylinderGeometry(r,r,len,10),new T.MeshStandardMaterial({color}));
    part.rotation.x=Math.PI/2;
    part.position.z=z;
    root.add(part);
  }
  root.name='HZS nozzle';
  root.visible=false;
  parent.add(root);
  return root;
}

const pickup=3.45;
export function makeCrew(ctx,parent,p,plan) {
  const {side,connection,target,path,length}=plan;
  const root=new T.Group();
  root.name='HZS crew';
  parent.add(root);
  const lead=firefighter(root,0),pump=firefighter(root,1),tip=nozzle(root),water=makeWater(root);
  const end=pickup+length/2.1, ready=end+.8;
  const attack=Math.atan2(path.at(-1).x-target.x,path.at(-1).z-target.z);
  const from=new T.Vector3(),position=new T.Vector3();
  const doors=[-1.6,-3.04];
  const pumpPos=ground(ctx,local(p,side*1.86,.02));
  const exit=doors.map(z=>ground(ctx,local(p,side*2.62,z)));
  const seats=doors.map(z=>local(p,side*.88,z));
  const face=p.heading-side*Math.PI/2;
  let time=0;

  function update(dt,returning,flow,f,inspect) {
    time=Math.max(0,Math.min(ready,time+(returning ? -dt : dt)));
    const progress=Math.max(0,Math.min(length,(time-pickup)*2.1));
    const hold=time>=pickup;
    const raised=ease((time-end)/.65);
    const aim=Math.atan2(target.y-path.at(-1).y-1.21,distance(path.at(-1),target));
    for (const [i,actor] of [lead,pump].entries()) {
      actor.group.visible=time>.41;
      if (!actor.group.visible) continue;
      const out=ease((time-.41)/.74);
      position.lerpVectors(seats[i],exit[i],out);
      position.y+=.38*(1-out);
      if (time>1.15) position.lerpVectors(exit[i],i ? pumpPos : path[0],ease((time-1.15)/(i ? 2.26 : 1.84)));
      if (!i && hold) {
        const j=clamp(progress/length)*(path.length-1),k=Math.min(path.length-2,Math.floor(j));
        position.lerpVectors(path[k],path[k+1],j-k);
      }
      actor.pose(position,hold ? (i ? face+Math.PI : attack) : face,dt,hold,
        i ? -.41 : -.21+(aim+.21)*raised,i ? 0 : inspect);
    }
    tip.visible=hold;
    if (!hold) { water.hide(); return; }
    lead.grip(tip.position);
    const preliminary=stream(tip.position,target);
    reach.set(0,0,-1).applyQuaternion(lead.group.quaternion);
    reach.y=-.23;
    if (preliminary) {
      from.subVectors(target,tip.position);
      from.y+=preliminary.lift;
      reach.lerp(from.normalize(),raised);
    }
    tip.quaternion.setFromUnitVectors(forward,reach.normalize());
    from.copy(tip.position).addScaledVector(reach,-.244);
    water.lay(connection,path,progress,from,lead.group);
    from.copy(tip.position).addScaledVector(reach,.33);
    const ray=flow && time>=ready ? stream(from,target) : null;
    const hit=ray ? contact(ctx.world,ray,f) : 0;
    water.flow(dt,ray,hit,f);
    return hit;
  }
  return {update,side,get ready(){return time>=ready;},get aboard(){return time<=0;},
    get door(){return ease(time/.5)*(1-ease((time-1.16)/.56));}};
}
