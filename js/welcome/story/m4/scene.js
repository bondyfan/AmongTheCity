import * as THREE from 'three';
import { makeCarMesh, setCarLod } from '../../../vehicles.js';
import { setCarState } from '../../../carmesh.js';
import { makeContactShadows } from '../../../carpaint.js';
import { lookFromSeed, seedAt } from '../../../carlook.js';
import { setHeadlights } from '../../../car-lights.js';
import { policeWarning } from '../../../police-siren.js';
import { parts } from '../../../police-gear-parts.js';
import { bayPoint, STOP_HALF_LENGTH, STOP_HALF_WIDTH } from '../../../k-silu.js';
import { SHELTER, distance, makeRoute } from './route.js';

// Fixed fittings share one draw per assembly. Only these geometries and
// materials are ours. Removing each stock car separately releases its pools.
function assembly(parent, name, build, unlit = false) {
  const p = parts();
  build(p);
  const material = unlit ? new THREE.MeshBasicMaterial({vertexColors:true})
    : new THREE.MeshStandardMaterial({vertexColors:true,metalness:.18,roughness:.65});
  const m = new THREE.Mesh(p.geometry(),material);
  m.name = name;
  m.castShadow = m.receiveShadow = !unlit;
  m.renderOrder = 1;
  parent.add(m);
  return m;
}

function bed(p) {
  const steel=0x5e6671, deck=0x999e9e, rubber=0x202126, amber=0xff931c;
  p.box(deck,2.42,.16,5.25,0,1.22,1.34, .028);
  for (const s of [-1,1]) {
    p.box(steel,.2,.34,4.7,s*.56,.95,1.38);
    p.box(deck,.08,.23,5.27,s*1.18,1.28,1.34,.028);
    p.box(rubber,.41,.035,5.16,s*.73,1.318,1.34,.028);
    for(let i=0;i<11;i++) p.box(i%2?0xc6281d:0xf2eee3,.024,.075,.43,s*1.228,1.28-.013*i,-.98+.46*i);
    for(const z of [-.08,2.8]) {
      // Wheel chocks and ratchet straps over the tread.
      for(const end of [-1,1]) p.box(amber,.31,.16,.13,s*.78,1.42-.028*(z-1.34),z+end*.31,end*.48);
      for(const end of [-1,1]) p.box(amber,.065,.058,.88,s*.899,1.67-.028*(z-1.34),z+end*.24,end*.91);
    }
    p.box(rubber,.48,.6,.05,s*.91,.57,2.04);
    p.box(steel,.13,.51,.1,s*.92,.84,3.8);
    p.box(0x41080b,.47,.23,.09,s*.87,1.02,3.94);
    p.box(0xffc023,.29,.12,.08,s*.37,.59,3.95);
  }
  p.box(steel,2.38,.2,.2,0,.59,3.81);
  p.box(0xecefe2,.52,.13,.035,0,.59,3.926);
  p.box(steel,2.12,.1,.25,0,3.87,-1.85);
}

function gantry(p) {
  // A temporary covered work lane beside K Silu. Open both ends and keep
  // the road-facing edge clear so the player can reverse or pull out early.
  p.box(0x343d46,.14,4.8,25,4.18,1.85,0);
  for(let i=-12;i<=12;i+=4) {
    p.box(0x5e6664,.28,4.75,.28,3.91,1.84,i);
    p.box(0x677076,.15,2.4,.14,3.04,3.17,i,0,0,-.8);
    p.box(0xf3b533,.35,.32,.32,3.91,.73,i);
  }
}

function canopy(p) {
  p.box(0x242e34,8.5,.23,25,0,4.28,0);
  for(let i=-12;i<=12;i+=4) p.box(0x47535d,8.4,.24,.21,0,4.05,i);
  for(const z of [-12.44,12.44]) {
    p.box(0x1d2123,8.42,.43,.12,0,4.17,z);
    for(let j=-5;j<=5;j++) p.box(0xffbc2c,.34,.47,.14,j*.74,4.17,z,0,0,-.52);
  }
}

// Face the approach. The board sits on the leading roof beam and lifts
// out of view with it when the chase camera looks down into the bay.
function entrance(p) {
  const yellow=0xffd12c;
  p.box(0x151d27,4.2,2.4,.15,0,5.51,12.4);
  for(const s of [-1,1]) {
    p.box(yellow,.13,2.4,.16,s*2.03,5.51,12.4);
    p.box(yellow,1.56,.36,.06,s*.58,5.1,12.5,0,0,s*.65);
  }
  p.box(yellow,.42,1.46,.06,0,5.73,12.5);
}

function stoppingBay(p,world,y) {
  const w=STOP_HALF_WIDTH, l=STOP_HALF_LENGTH;
  const point=([u,v],lift)=>{
    const [x,z]=bayPoint(u,v);
    return [u,world.surfaceY(x,z).y-y+lift,v];
  };
  function stripe(color,thickness,lift) {
    const line=corners=>p.face(color,corners.map(q=>point(q,lift)));
    const t=thickness/2;
    for (const x of [-w,w]) line([[x-t,-l],[x-t,l],[x+t,l],[x+t,-l]]);
    for (const z of [-l,l]) line([[-w-t,z-t],[-w-t,z+t],[w+t,z+t],[w+t,z-t]]);
    for (const [x,z] of [[-2.2,16],[-1.1,13],[0,10.5]]) {
      for (const side of [-1,1]) {
        const end=x+side*1.35;
        const arm=[[x,z-t],[x,z+t],[end,z+1+t],[end,z+1-t]];
        line(side>0?arm:arm.reverse());
      }
    }
  }
  stripe(0x161b22,.54,.035);
  stripe(0xffd12c,.32,.052);
}

// Only the wall opposite the road is solid. Leave the two exits and the
// entire road side open. Never take over another scene's collision hook.
function fitWall(world,cover) {
  const previous=world.storyCoach;
  if (previous) return;
  const c=Math.cos(SHELTER.h), s=Math.sin(SHELTER.h);
  const wall={
    support() {}, carrying:()=>false,
    covered(x,z,y) {
      x-=SHELTER.x; z-=SHELTER.z;
      return y<cover.position.y+4 && Math.abs(x*c-z*s)<4.25 && Math.abs(x*s+z*c)<12.5;
    },
    collide(pos,r=.4,opts) {
      const x=pos.x-SHELTER.x,z=pos.z-SHELTER.z;
      if (Math.abs(x)>8 || Math.abs(z)>15 || (opts?.yLo??0)>cover.position.y+4.4) return false;
      const u=x*c-z*s-4.05,v=x*s+z*c;
      const du=r+.22-Math.abs(u), dv=r+12.5-Math.abs(v);
      if (du<=0 || dv<=0) return false;
      const a=du<dv?Math.sign(u||-1)*du:0, b=du<dv?0:Math.sign(v||1)*dv;
      pos.x+=a*c+b*s;
      pos.z+=b*c-a*s;
      return true;
    },
  };
  world.storyCoach=wall;
  return ()=>{ if (world.storyCoach===wall) world.storyCoach=previous; };
}

function trim(p) {
  for(const s of [-1,1]) {
    p.box(0x0c4856,.025,.22,2.06,s*.959,1.13,1.19,0,0,s*.14);
    p.box(0xf07019,.025,.067,2.06,s*.946,1.285,1.19,0,0,s*.15);
    p.box(0x252729,.06,.12,.09,s*.77,1.991,.72);
    p.box(0x252729,.06,.12,.09,s*.77,1.967,1.85);
  }
  p.box(0x393e41,1.79,.05,.085,0,2.06,.72);
  p.box(0x393e41,1.79,.05,.085,0,2.035,1.85);
  p.box(0xff9827,.56,.11,.15,0,2.14,.72);
}

// The service stripes stay with the van after delivery. Hold only the
// fitting while the car is parked, not the tow truck or the chase scene.
function fitVan(van) {
  const mesh=assembly(van.mesh.userData.body,'servis',trim);
  function remove() {
    van.mesh.removeEventListener('removed',remove);
    mesh.removeFromParent();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  van.mesh.addEventListener('removed',remove);
}

export function scenery(ctx,van) {
  const {scene,world,traffic,storyCars}=ctx;
  const root=new THREE.Group(), fittings=[];
  const siren=policeWarning(60);
  let cab,bmw,beacons,tail,cover,lid,releaseWall,patrol,patrolRoute;
  let clock=0, lines, board, guiding=false;
  function guide(visible) {
    guiding=visible;
    if (lines) lines.visible=board.visible=visible;
  }
  function fit(...args) {
    const m=assembly(...args);
    fittings.push(m);
    return m;
  }
  function shade(parent,width,length) {
    const shadow=makeContactShadows(1);
    shadow.setMatrixAt(0,new THREE.Matrix4().makeScale(width,1,length).setPosition(0,.035,0));
    shadow.count=1;
    shadow.frustumCulled=true;
    fittings.push(shadow);
    parent.add(shadow);
  }
  function dropPatrol() {
    siren.stop();
    if (!patrol) return;
    traffic.setSiren(patrol,false);
    storyCars.dropPatrol(patrol);
    patrol=null;
  }
  function dispose() {
    releaseWall?.();
    dropPatrol();
    cab?.group.removeFromParent();
    bmw?.group.removeFromParent();
    root.removeFromParent();
    for(const m of fittings) {
      m.removeFromParent();
      if (m.isInstancedMesh) m.dispose();
      m.geometry.dispose();
      m.material.dispose();
    }
    fittings.length=0;
  }
  try {
    fitVan(van);
    root.name='Odtah';
    scene.add(root);
    shade(root,3.7,10);
    cab=makeCarMesh(0xe99217,'semi');
    cab.group.position.z=-.94;
    root.add(cab.group);
    setCarState(cab.group,true,false);
    fit(root,'plošina',bed);
    // Vehicles.add seeds the finish and registration from the parking
    // position. Use the same quarter-metre cell as the unloading bay in M5.
    bmw=makeCarMesh(0xc51219,'bmw',lookFromSeed('bmw',seedAt(4999.31,665.65)));
    bmw.group.position.set(0,1.333,1.36);
    bmw.group.rotation.x=.028;
    root.add(bmw.group);
    fit(bmw.group,'škrábanec',p=>{
      p.box(0xc8bbb2,.34,.016,.018,.39,.809,2.344,0,0,-.09);
      p.box(0x5c4645,.14,.012,.02,.58,.792,2.344,0,0,.13);
    });
    beacons=fit(root,'majáky',p=>{
      for (const s of [-1,1]) p.tube(0xffaa19,.13,.2,s*.84,4.02,-1.85);
    },true);
    tail=fit(root,'světla odtahu',p=>{
      for (const s of [-1,1]) p.box(0xff2010,.36,.13,.04,s*.87,1.03,4);
    },true);
  } catch (e) {
    dispose();
    throw e;
  }

  function place(p,speed,step,dt,braking) {
    clock+=dt;
    const {x,z,h}=p, y=world.surfaceY(x,z).y;
    const sx=Math.sin(h)*2, sz=Math.cos(h)*2;
    const dy=world.surfaceY(x-sx,z-sz,y).y-world.surfaceY(x+sx,z+sz,y).y;
    root.position.set(x,y+.025,z);
    root.rotation.set(Math.atan2(dy,4),h,0,'YXZ');
    for (const w of cab.wheels) w.rotation.x-=step/.5;
    const far=distance(van,p)>80;
    setCarLod(cab.group,far);
    setCarLod(bmw.group,far);
    beacons.material.color.setScalar(clock%1<.15 || (clock+.75)%1<.1 ? 2.8 : .3);
    tail.material.color.setScalar(braking || speed<1 ? 2.2 : .45);
    if (!cover && distance(van,SHELTER)<175) {
      cover=fit(scene,'průjezd',gantry);
      cover.position.set(SHELTER.x,world.surfaceY(SHELTER.x,SHELTER.z).y,SHELTER.z);
      cover.rotation.y=SHELTER.h;
      lid=fit(cover,'střecha',canopy);
      board=fit(lid,'vjezd pod střechu',entrance,true);
      lines=fit(cover,'žluté stání',p=>stoppingBay(p,world,cover.position.y),true);
      guide(guiding);
      shade(cover,11,30);
      releaseWall=fitWall(world,cover);
    }
  }

  function pass(metres,speed) {
    patrolRoute??=makeRoute(true);
    if (metres>=patrolRoute.length) return dropPatrol();
    const {x,z,h}=patrolRoute.pose(metres);
    if (!patrol) {
      patrol=traffic.spawnPatrol(x,z,h);
      patrol.ignition='running';
      patrol.story=true;
      setHeadlights(patrol,true);
      traffic.setSiren(patrol,true);
    }
    Object.assign(patrol,{x,z,heading:h,speed,y:world.surfaceY(x,z).y});
    patrol.mesh.position.set(x,patrol.y,z);
    patrol.mesh.rotation.y=h;
    siren.update(patrol);
    return patrol;
  }

  // Only while parked. No FOV, controls or world clock overrides.
  function shot(type,time) {
    const camera=ctx.camera;
    if (!camera) return;
    if (type==='bmw' || type==='hall') {
      const t=root.position, h=root.rotation.y;
      const side=type==='bmw' ? -3.4+time*.32 : 4.8-time*.14;
      camera.position.set(t.x+Math.sin(h)*6.8+Math.cos(h)*side,t.y+2,
        t.z+Math.cos(h)*6.8-Math.sin(h)*side);
      camera.lookAt(t.x+Math.sin(h)*1.95,t.y+1.91,t.z+Math.cos(h)*1.95);
    } else if (type==='pass' && patrol) {
      const eyeX=van.x+2.55, eyeZ=van.z-3.6;
      camera.position.set(eyeX,van.y+1.48,eyeZ);
      camera.lookAt(patrol.x,patrol.y+1.05,Math.max(eyeZ-10,patrol.z));
    }
  }
  function roof() {
    if (!cover || !ctx.camera) return;
    const eye=ctx.camera.position;
    // The usual chase camera can be zoomed out above the canopy.
    lid.visible=distance(van,SHELTER)>22 || eye.y<cover.position.y+3.75;
  }
  return {place,pass,shot,roof,guide,dispose};
}
