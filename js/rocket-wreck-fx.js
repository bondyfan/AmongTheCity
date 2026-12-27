import { Vector3 } from 'three';
import { own } from './shot-car.js';
import { isJet, isRotor } from './rocket-impact.js';
import { createLayer as smokeLayer } from './incidents/smoke.js';
import { flameTexture, flameVolume, bendFlames, firePulse } from './incidents/flame-volume.js';

const clamp=t=>Math.max(0,Math.min(1,t));
const frameParts=/airframe|silhouette|Curved glazing|Canopy and HUD|Parked rotor|^Blades$|Armoured fuselage|Troop cabin|Sliding door/;

// The fleet and aircraft templates share buffers. Cars already have private
// copies for punctures and lamp damage, released by straighten(). Only keep
// aircraft copies while this particular wreck has a mesh in the scene.
export function scorch(c) {
  const air=isRotor(c)||isJet(c), original=new Map();
  const fittings=[];
  function burn(m) {
    if (isRotor(c) && (m===c._tail || m===c._rotor || m.name==='Beacon' ||
        (m.geometry?.type==='PlaneGeometry' && m.material?.alphaTest>0))) {
      fittings.push({m,pos:m.position.clone(),visible:m.visible});
      if (m.geometry?.type==='PlaneGeometry') m.visible=false;
      else {
        const bend=clamp((m.position.z-1.25)/3);
        m.position.x+=.49*bend;
        m.position.y-=.78*bend+.14*clamp(m.position.y-1);
      }
    }
    if (!m?.geometry?.attributes.color) return;
    if (air) {
      if (!frameParts.test(m.name)) return;
      original.set(m,m.geometry);
      m.geometry=m.geometry.clone();
    } else own(c,m);
    const {position:p,color,cfx,cpbr}=m.geometry.attributes;
    const blade=/rotor|Blades/.test(m.name);
    for (let i=0;i<p.count;i++) {
      const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
      const grain=.5+.24*Math.sin(x*17+y*19)+.26*Math.sin(13*z-5*x);
      const heat=clamp(.65+.38*grain+.21*y-(air ? .052 : .09)*Math.abs(z));
      const soot=.011+.043*grain;
      const paint=cfx?.getX(i)??0, keep=(1-heat)*.53;
      color.setXYZ(i,soot+keep*color.getX(i),soot*.87+keep*color.getY(i),soot*.76+keep*color.getZ(i));
      cfx?.setXYZW(i,paint*keep,0,0,0);
      cpbr?.setXYZW(i,.94,.06,.02,0);
      if (blade) {
        const tip=clamp((Math.abs(x)-.85)/3);
        p.setXYZ(i,x,y-tip*(x>0 ? .81 : .39)-(m.name==='Parked rotor' ? .14 : 0),z+tip*.41);
      } else if (isRotor(c) && !c.patrolAir) {
        const bend=clamp((z-1.25)/3);
        p.setXYZ(i,x+.49*bend,y-.78*bend-.14*clamp(y-1),z);
      } else if (!air) {
        const crush=clamp(y-.6)*clamp(.8-z*.45);
        p.setY(i,y-crush*(.17+.12*grain));
      }
    }
    for (const attr of [color,cfx,cpbr,p]) if (attr) attr.needsUpdate=true;
    m.geometry.computeVertexNormals();
  }
  if (air) c.mesh?.traverse(burn);
  else if (c.armourModel) c.armourModel.traverse(burn);
  else {
    const state=c.mesh?.userData?.carState;
    burn(state?.body);
    burn(state?.far);
    burn(c._tr?.body);
  }
  return ()=>{
    for (const {m,pos,visible} of fittings) {
      m.position.copy(pos);
      m.visible=visible;
    }
    for (const [part,geometry] of original) {
      part.geometry.dispose();
      part.geometry=geometry;
    }
    original.clear();
  };
}

const face={ux:1,uz:0,nx:0,nz:1};
const origin=new Vector3(), eye=new Vector3();
const MAX_FIRES=4;

export function fireAt(c,age) {
  if (age>=48 || c.sinking || c.mesh?.visible===false) return;
  const rotor=isRotor(c), jet=isJet(c);
  const height=rotor ? 1.18 : jet ? .55 : c.len>6 ? 1.28 : .78;
  const at=new Vector3(0,height,rotor ? .58 : jet ? 3.15 : -c.len*.32);
  if (c.armourModel) at.set(0,1.85,1.25);
  if (c._body) at.applyQuaternion(c._body.quaternion);
  else if (c.mesh?.userData?.body) at.y+=c.mesh.userData.body.position.y;
  const co=Math.cos(c.heading), si=Math.sin(c.heading);
  const x=c.x+co*at.x+si*at.z, z=c.z-si*at.x+co*at.z, y=c.y+at.y;
  const intensity=age<30 ? (.43+.57*clamp(age/1.1))*clamp((30-age)/14) :
    .22*clamp((48-age)/18);
  return {x,y,z,groundY:y,age,phase:age<30?'burn':'smoulder',intensity,wetness:0,
    id:c.rocketWreck, radius:rotor?3:2.4, vehicle:true};
}

export function wreckEffects(ctx) {
  const smoke=smokeLayer(ctx), views=new Map(), lights=[];
  let texture;
  function clear(view) {
    view.removeFromParent();
    view.geometry.dispose();
    view.material.dispose();
  }
  function update(dt,fires) {
    const {scene,camera,climate}=ctx;
    const pos=camera.position;
    for (const f of fires) f.distance=pos.distanceTo(f);
    fires.sort((a,b)=>a.distance-b.distance);
    fires.length=Math.min(fires.length,MAX_FIRES);
    smoke.update(dt,fires);
    lights.length=0;
    for (const f of fires) {
      if (f.phase!=='burn' || f.distance>220 || f.intensity<.01) continue;
      let mesh=views.get(f.id);
      if (!mesh) {
        const sites=[{x:0,y:0,z:0,width:.72},{x:.39,y:-.21,z:.42,width:.35},
          {x:-.32,y:-.19,z:-.46,width:.42}];
        mesh=flameVolume(sites,texture??=flameTexture(),origin);
        mesh.userData.vents=sites;
        mesh.name='Vehicle fire';
        views.set(f.id,mesh);
        scene.add(mesh);
      }
      mesh.position.copy(f);
      const pulse=firePulse(f.age,.33);
      const wind=climate?.wind??.36;
      // Noise in local metres keeps the flame continuous while the emitter
      // travels. Already released smoke and embers stay in world space.
      mesh.next=(mesh.next??0)-dt;
      if (mesh.next<=0) {
        eye.subVectors(pos,f);
        bendFlames(mesh,mesh.userData.vents,face,origin,f.age,f.intensity,wind,f.radius,eye);
        mesh.next=f.distance<45 ? 1/35 : 1/16;
      }
      mesh.material.color.setRGB(8.7,5.3,1.9).multiplyScalar(pulse);
      mesh.material.opacity=clamp(f.intensity*2);
      if (f.distance<75) lights.push({x:f.x,y:f.y+.85,z:f.z,nx:0,nz:0,offset:1,
        range:12,amber:.85,power:76*pulse*f.intensity});
    }
    if (lights.length) scene.userData.vehicleFireLights=lights;
    else delete scene.userData.vehicleFireLights;
    for (const [key,mesh] of views) if (!fires.some(f=>f.id===key && f.phase==='burn' && f.distance<=220 && f.intensity>=.01)) {
      clear(mesh);
      views.delete(key);
    }
    if (!views.size && texture) { texture.dispose(); texture=null; }
  }
  function dispose() {
    smoke.dispose();
    for (const mesh of views.values()) clear(mesh);
    views.clear();
    texture?.dispose();
    texture=null;
    delete ctx.scene.userData.vehicleFireLights;
  }
  return {update,dispose};
}
