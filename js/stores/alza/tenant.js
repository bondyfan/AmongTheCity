import * as T from 'three';
import { WALK } from '../../config.js';
import { tenantSize } from './branch.js';
import { alzaLogo } from './logo.js';
import { pickupRoom } from './room.js';
import { dimmer, indoorNight } from '../../indoor-light/core.js';

// Leave the original door free, particularly the E action on a block of
// flats. Put the pickup entrance to its right, on the same street frontage.
export function tenantDoor(e) {
  const offset=Math.min((e.len||10)/2-.6,(e.w||2)/2+1.02);
  return {...e,x:e.x+e.nz*offset,z:e.z-e.nx*offset};
}

function plaque(scene,e,y) {
  const canvas=document.createElement('canvas');
  canvas.width=512;
  canvas.height=192;
  const g=canvas.getContext('2d');
  g.fillStyle='#00539f';
  g.fillRect(0,0,512,192);
  alzaLogo(g,512,136,false,'#fff','#00539f');
  g.fillStyle='#b9e338';
  g.fillRect(0,136,512,56);
  g.fillStyle='#162136';
  g.font='800 38px Arial';
  g.textAlign='center';
  g.fillText('VÝDEJNA',256,178);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  const mesh=new T.Mesh(new T.BoxGeometry(1.11,.417,.14),new T.MeshBasicMaterial({map}));
  mesh.name='Alza.cz / vstup';
  mesh.onBeforeRender=()=>mesh.material.color.setScalar(dimmer(indoorNight.value));
  mesh.position.set(e.x+.16*e.nx,y+1.62,e.z+.16*e.nz);
  mesh.rotation.y=Math.atan2(e.nx,e.nz);
  scene.add(mesh);
  return ()=>{mesh.removeFromParent();mesh.geometry.dispose();map.dispose();mesh.material.dispose();};
}

// Hosts with their own shop model (Globus) never appear in Interiors.models.
export function scanTenants(sim,focus,buildings) {
  let nearest=null,best=38;
  for(const f of buildings) {
    const m=sim.models.get(f._id),shop=sim.world.stores?.recs?.get(f._id);
    if(m?.damaged || m?.plan?.alza || !(m||shop))continue;
    const site=shop?.site;
    const entries=site ? [{x:site.door.x,z:site.door.z,w:site.door.w,len:site.front.len,nx:site.nx,nz:site.nz}]
      : m.plan.block?.entrances ?? [m.plan.entrance];
    for(const entry of entries) {
      if(!entry)continue;
      const e=tenantDoor(entry),y=site?shop.base+site.floor:m.plan.floors[0].y;
      const distance=Math.hypot(focus.x-e.x,focus.z-e.z);
      const points=(f._alza||[]).filter(p=>Math.hypot(focus.x-p[0],focus.z-p[1])<8);
      const d=points.length ? 0 : distance;
      if(d<best) {
        best=d;
        nearest={f,e,y,points,mark:distance<38};
      }
    }
  }
  const prev=sim.alzaTenant;
  if(prev?.e.x===nearest?.e.x && prev?.e.z===nearest?.e.z && prev?.y===nearest?.y && prev?.mark===nearest?.mark) {
    if(prev) prev.points=nearest.points;
    return;
  }
  prev?.dispose?.();
  sim.alzaTenant=nearest;
  if(nearest?.mark) nearest.dispose=plaque(sim.scene,nearest.e,nearest.y);
}

export function atTenant(sim,player) {
  const unit=sim?.alzaTenant;
  if(!unit || Math.abs(player.y-unit.y)>1.65)return;
  const {x,z}=player.pos,{e}=unit;
  const u=(x-e.x)*e.nz-(z-e.z)*e.nx,v=(x-e.x)*e.nx+(z-e.z)*e.nz;
  if((Math.abs(u)<1.17 && v>-.44 && v<2.6) ||
    unit.points.some(([a,b])=>Math.hypot(a-x,b-z)<2.1)) return unit;
}

export function moveInUnit(l,pos,dx,dz) {
  const r=WALK.radius;
  for(const axis of ['x','z']) {
    const delta=axis==='x'?dx:dz;
    if(!delta)continue;
    pos[axis]+=delta;
    for(const {x,z,w,d} of l.items) {
      const px=pos.x-x,pz=pos.z-z;
      if(Math.abs(px)>=w/2+r-1e-8 || Math.abs(pz)>=d/2+r-1e-8) continue;
      if(axis==='x') pos.x=x+Math.sign(px)*(w/2+r);
      else pos.z=z+Math.sign(pz)*(d/2+r);
    }
  }
}

// A private first-person walk like a fitting-room visit. The same WebGPU
// backend presents it. Network and save coordinates stay at the shop door.
export function enterUnit(unit,input,player,hint,mobile) {
  const room=unit.room ? unit.room(unit) : pickupRoom(tenantSize(unit.e),true);
  const scene=new T.Scene();
  scene.add(room.group);
  scene.userData.interiorVisit={pickup:room};
  const camera=new T.PerspectiveCamera(77,1,.038,50);
  const pos={x:0,z:-1.05};
  let yaw=0,pitch=-.105,elapsed=0,done=false;
  const controller=new AbortController(),signal=controller.signal;
  const target=player.pos,origin={...target};
  function keys(ev) {
    if(ev.metaKey||ev.ctrlKey)return;
    ev.stopImmediatePropagation();
    if(ev.type==='keyup') {input.keys.delete(ev.code);return;}
    input.keys.add(ev.code);
    if(!ev.repeat && ['Escape','KeyE'].includes(ev.code))done=true;
  }
  window.addEventListener('keydown',keys,{signal,capture:true});
  window.addEventListener('keyup',keys,{signal,capture:true});
  input.keys.clear();
  input.cancelCombat();
  input.takeDrag();
  player.speed=0;
  hint.textContent=(unit.name || 'Alza.cz')+(mobile ? '   ·   Páčka pro pohyb   ·   Akce pro odchod' :
    '   ·   WASD pro pohyb   ·   Pravé tlačítko myši nebo šipky pro rozhlížení   ·   E ven');
  hint.classList.remove('hidden');
  return {
    scene,camera,
    step(dt,aspect) {
      if(done || player.ragdoll || Math.hypot(origin.x-target.x,origin.z-target.z)>.5)return false;
      const drag=input.takeDrag(),pressed=k=>Number(input.keys.has(k));
      yaw+=(pressed('ArrowLeft')-pressed('ArrowRight'))*dt*1.95-drag.x*.003;
      pitch=T.MathUtils.clamp(pitch-drag.y*.003,-1.23,1.23);
      const x=input.touch.active?input.moveX:pressed('KeyD')-pressed('KeyA');
      const z=input.moveZ,s=dt*2.85/Math.max(1,Math.hypot(x,z));
      moveInUnit(room.layout,pos,s*(x*Math.cos(yaw)+z*Math.sin(yaw)),s*(z*Math.cos(yaw)-x*Math.sin(yaw)));
      if(pos.z>-.69 && Math.abs(pos.x)<room.layout.door/2)return false;
      elapsed+=dt*Math.hypot(x,z);
      camera.position.set(pos.x,1.61+.022*Math.sin(elapsed*10),pos.z);
      camera.rotation.set(pitch,yaw,0,'YXZ');
      camera.aspect=aspect;
      camera.updateProjectionMatrix();
      room.update(dt);
      return true;
    },
    dispose() {
      controller.abort();
      room.dispose();
      hint.classList.add('hidden');
      input.keys.clear();
      input.cancelCombat();
      input.takeDrag();
      input.takeWheel();
    },
  };
}
