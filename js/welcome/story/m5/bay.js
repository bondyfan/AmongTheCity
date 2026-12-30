import * as T from 'three';
import { scenery } from '../../../prologue-kit.js';
import { WALLS, CRATES, FURNITURE, DOOR, at, local, HALF, reach, warehouseFloor } from './layout.js';

function shell(k,tags) {
  const b=k.box;
  b(0,-.091,-6.2,12.1,.18,12.6,0x7d817a);
  for (const [x,z,w,d] of WALLS) {
    b(x,2,z,w,4.6,d,0x516169);
    b(x,.57,z,w+.035,1.35,d+.035,0x113c46);
    b(x,1.3,z,w+.04,.07,d+.04,0xc79550);
  }
  for (const side of [-1,1]) {
    const x=side*5.79;
    for (let z=-.6;z>-12;z-=2.2) {
      b(x,2,z,.17,4.3,.16,0x263e48);
      b(x,2.83,z,.22,.13,1.8,0x91bcc2,0,true);
    }
    b(side*1.72,.016,-5.7,.045,.02,10.4,0xc79643,0,true);
    b(side*1.91,1.54,.18,.19,3.2,.2,0x1d282c);
    for(let i=0;i<8;i++) b(side*1.91,.24+.37*i,.29,.2,.125,.02,0xffbc41,-.39,true);
  }
  k.sign(-3.74,2.07,.15,2.6,.59,['VÝDEJ   05'],0,'#1b2b35');
  k.sign(3.71,2.07,.15,2.6,.59,['VSTUP ZAKÁZÁN'],0,'#892d1c');
  for(const [x,z,w,d] of CRATES) {
    b(x,.86,z,w,1.83,d,0x6a4830);
    for(const dir of [-1,1]) {
      b(x+dir*(w/2-.16),.86,z,.115,1.87,d+.07,0xc58b50);
      for(const y of [.14,1.61]) b(x,y,z+dir*d/2,w,.15,.1,0xc58b50);
      b(x,.87,z+dir*d/2,2.55,.14,.08,0xb68349,.54);
    }
    k.sign(x,1.21,z+d/2+.065,.72,.36,['↑ ↑    SKLO'],0,'#d7c8a9','#261e17');
  }
  for (const [x,z,w,d] of FURNITURE) {
    b(x,.44,z,w,.88,d,0x243743);
    b(x,.92,z,w+.08,.08,d+.08,0xa39a81);
  }
  k.sign(-5.65,1.9,-5.7,2.5,.51,['DOKLADY'],Math.PI/2);
  k.sign(5.65,1.9,-4.7,2.5,.51,['DISPEČINK'],-Math.PI/2);
  for(let i=0;i<12;i++) {
    b(-5.35,1.20,-6.7+i*.16,.52,.5,.136,i===8 ? 0xcf2720 : 0x126586);
    b(-5.08,1.28,-6.7+i*.16,.016,.17,.1,0xf5ebca,0,true);
  }
  b(-5.29,1.7,-5.7,.9,.09,2.28,0x344c55);
  b(-4.84,1.635,-5.7,.03,.046,1.99,0xffdca5,0,true);
  b(5.06,1.36,-5,.17,.7,1.12,0x081113);
  b(4.96,1.36,-5,.03,.59,.97,0x1a7077,0,true);
  for (let i=0;i<8;i++) b(4.93,1.59-i*.066,-5.1,.018,.02,.4+.29*(i%2),0x6bdbb7,0,true);
  for(let i=0;i<3;i++) {
    b(4.35+i*.09,.972+i*.012,-4.12+i*.07,.57,.014,.41,0xe1c796,0,true);
    b(4.5,.973,-5.1,.35,.052,.73,0x0c161b);
    const x=(i-1)*3.6;
    b(x,1.62,-12.1,2.8,1.22,.16,0x192f3e);
    k.sign(x,2.02,-11.72,2.72,.66,[tags[i]],0,'#071822','#ffe8a6');
    b(x,1.6,-11.91,.04,.16,.12,0xfbead4,0,true);
    b(x,1.43,-11.88,.16,.25,.08,0x0c1116);
    b(x,1.33,-11.87,.17,.04,.09,0xffbe53,0,true);
  }
  k.sign(0,2.73,-12.32,2.05,.48,['KLÍČE']);
}

// Draw the same strip that the exposure timer uses. Box shadows truncate
// its length even on devices without dynamic shadow maps.
function scanner(root,ground,free) {
  const strip = new T.PlaneGeometry(1,1);
  const light = new T.MeshBasicMaterial({color:0xc78729,transparent:true,opacity:.38,depthWrite:false,side:T.DoubleSide});
  // The crowned service lane is higher than the dirt on both sides.
  // Follow its profile instead of projecting through the asphalt.
  const depths=[0,2.4,3.575,5.6,6.8,9.5];
  const heights=depths.map(v=>Array.from({length:15},(_,j)=>ground(j-7,v)));
  const count=18, dx=2*HALF/count;
  const patches=new T.InstancedMesh(strip,light,count*(depths.length-1));
  patches.frustumCulled=false;
  root.add(patches);
  const patch=new T.Object3D();
  const lamp=new T.Group();
  lamp.name='Kamera 05';
  root.add(lamp);
  const fixture = scenery(lamp);
  fixture.box(0,0,0,.49,.33,.32,0x222a34);
  fixture.box(0,-.08,.17,.36,.15,.06,0xffe9ad,0,true);
  fixture.finish();
  free.push(()=>{patches.dispose();strip.dispose();light.dispose();fixture.dispose();});
  return (beam,seen,open)=>{
    lamp.position.set(beam,3.74,.4);
    patches.visible=lamp.visible=!open;
    if(open) return;
    light.color.setHex(seen ? 0xd3391d : 0xc78729);
    patches.count=0;
    for(let i=0;i<count;i++) {
      const u=beam-HALF+dx*(i+.5), depth=reach(u), j=Math.floor(u+7);
      const y=h=>h[j]+(u+7-j)*(h[j+1]-h[j]);
      let near=y(heights[0]);
      for (let k=1;k<depths.length && depths[k]<=depth;k++) {
        const far=y(heights[k]), span=depths[k]-depths[k-1];
        patch.position.set(u,.18+(near+far)/2,depths[k]-span/2);
        patch.rotation.x=-Math.PI/2-Math.atan2(far-near,span);
        patch.scale.set(dx+.004,Math.hypot(span,far-near)+.004,1);
        patch.updateMatrix();
        patches.setMatrixAt(patches.count++,patch.matrix);
        near=far;
      }
    }
    patches.instanceMatrix.needsUpdate=true;
  };
}

// City WebGPU collects spill from the same world-space LED sprites as
// emergency light bars. The lights belong to this set, including teardown.
function workLight(root,free,x,y,z,color,power) {
  const mat=new T.SpriteMaterial({color,transparent:true,opacity:0,depthWrite:false});
  const bulb=new T.Sprite(mat);
  bulb.name='Patrol beacon';
  bulb.userData.beaconPower=power;
  bulb.position.set(x,y,z);
  bulb.scale.set(.12,.06,1);
  bulb.rotation.z=Math.PI/2;
  root.add(bulb);
  free.push(()=>{bulb.removeFromParent();mat.dispose();});
  return bulb;
}

export function bay(ctx,tags,free) {
  const {world,scene}=ctx;
  const old=world.storyCoach;
  if (old) throw Error('Obsazený prostor pro příběh');
  const root=new T.Group();
  root.name='Noční směna · výdej';
  function height(u,v) {
    const p=at(u,v);
    return world.walkY(p.x,p.z);
  }
  let base=height(0,0);
  for (const u of [-5,0,5]) for (const v of [-12,-6,0]) base=Math.max(base,height(u,v));
  base+=.14;
  root.position.set(DOOR.x,base,DOOR.z);
  root.rotation.y=DOOR.h;
  scene.add(root);
  free.push(()=>root.removeFromParent());
  function kit() {
    const g=new T.Group();
    root.add(g);
    const k=scenery(g);
    free.push(()=>k.dispose());
    return {g,k};
  }
  const main=kit(),roof=kit(),gate=kit(),lamp=kit();
  shell(main.k,tags);
  for (const sign of main.g.children) if (sign.position.z===-11.72) sign.rotation.x=-.83;
  // The lintel lifts with the cutaway so the doorway stays visible.
  roof.k.box(0,3.72,0,3.68,1.2,.25,0x243b46);
  roof.k.box(0,3.03,.22,3.48,.055,.15,0xaffbff,0,true);
  roof.k.box(0,3.76,.18,10.64,.09,.16,0x192f3e);
  roof.k.box(0,4.31,-6,12.7,.24,13.4,0x30414d);
  for(const z of [-3,-6,-9]) {
    roof.k.box(0,4.05,z,12,.26,.23,0x18272c);
    roof.k.box(0,3.86,z,5,.075,.22,0xffe5b3,0,true);
  }
  gate.k.box(0,1.51,0,3.6,3.2,.14,0x505c63);
  for(let i=0;i<15;i++)gate.k.box(0,.1+.2*i,.09,3.6,.024,.054,0x1a262c);
  gate.k.sign(0,1.57,.14,.96,.53,['OTEVŘÍT'],0,'#0b6551');
  lamp.k.box(0,3.4,.31,.52,.25,.27,0xff2e18,0,true);
  for (const set of [main,roof,gate,lamp]) set.k.finish();
  for (const mesh of main.g.children) {
    const m=mesh.material;
    if (m.emissive) m.emissive.copy(m.color).multiplyScalar(.09);
  }
  let opening=0;
  const floor=warehouseFloor(base,()=>opening>.68);
  world.storyCoach=floor;
  free.push(()=>{ if(world.storyCoach===floor) world.storyCoach=old; });
  const scan=scanner(root,(u,v)=>height(u,v)-base,free);
  const warm=workLight(root,free,-2.5,3.6,-6.5,0xffdbac,4);
  workLight(root,free,3.1,3.5,-5.7,0xa6eaff,3.5);
  workLight(root,free,0,3,.4,0xb7e6ff,3);
  workLight(root,free,-13.5,4.2,3.9,0xffdab1,4.3);
  return {
    update(dt,t,beam,seen,open,alarm,overhead,near) {
      root.visible=near;
      if (!near) return;
      roof.g.visible=!overhead;
      if (open) opening=Math.min(1,opening+dt*1.65);
      gate.g.position.y=opening*3.21;
      gate.g.visible=opening<1;
      scan(beam,seen,open);
      lamp.g.visible=alarm && t%1<.48;
      warm.material.color.setHex(lamp.g.visible ? 0xff2808 : 0xffdbac);
      warm.userData.beaconPower=lamp.g.visible ? 9 : 4;
    },
    camera(camera,pos,yard) {
      const p=local(pos);
      const centre=yard ? 2.8+p.v*.29 : Math.max(-8.8,Math.min(p.v,-2.4));
      const x=yard ? p.u*.48 : Math.max(-2.2,Math.min(2.2,p.u*.45));
      const eye=at(x,yard ? 8.45 : centre+4.4), focus=at(x,centre);
      camera.position.set(eye.x,base+(yard ? 12 : 11.3),eye.z);
      camera.lookAt(focus.x,base+.5,focus.z);
      ctx.storyCars.aim?.(DOOR.h);
    },
  };
}
