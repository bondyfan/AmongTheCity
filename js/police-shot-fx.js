import * as THREE from 'three';
import { pistolFlash } from './first-person/pistol-flash.js';
import { ShotFx } from './shot-fx.js';

const axis = new THREE.Vector3(0,1,0);
const plume = pistolFlash();
const core = new THREE.SphereGeometry(1,8,6);
const streak = new THREE.CylinderGeometry(1,.14,1,6);
const colors = [];
for (let i=0; i<streak.attributes.position.count; i++) {
  colors.push(...(streak.attributes.position.getY(i)>0 ? [1,.84,.42] : [.12,.042,.006]));
}
streak.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));

// Only the portion of the resolved segment passing the player can whistle.
// A wall in front of the player must also cut off the sound.
export function nearPass(origin, direction, end, x, y, z) {
  const t = (x-origin.x)*direction.x + (y-origin.y)*direction.y + (z-origin.z)*direction.z;
  if (t <= 0 || t >= end) return null;
  const point = new THREE.Vector3().copy(origin).addScaledVector(direction,t);
  const clearance = Math.hypot(point.x-x,point.y-y,point.z-z);
  return clearance < 2.5 ? {point, direction, clearance, t} : null;
}

function glow(scene,geometry) {
  const mesh = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({
    transparent:true, depthWrite:false, toneMapped:false, blending:THREE.AdditiveBlending,
    vertexColors:!!geometry.attributes.color,
  }));
  mesh.material.color.multiplyScalar(3);
  mesh.visible = false;
  scene.add(mesh);
  return mesh;
}

// Meshes participate in the WebGPU depth test. The simulation resolves
// damage once at fire time, while sounds and debris follow the visible tip.
export class PoliceShotFx {
  constructor(scene, dust, audio) {
    this.scene = scene;
    this.audio = audio;
    this.surface = new ShotFx(scene,dust);
    this.flights = [];
    this.cursor = 0;
  }

  fire(origin,direction,end,hit,pass,air,cannon,muzzle,round=null) {
    const index = this.cursor++ % 24;
    const r = this.flights[index] ??= {
      line:glow(this.scene,streak), flame:glow(this.scene,plume), hot:glow(this.scene,core),
      dir:new THREE.Vector3(), local:new THREE.Vector3(), origin:new THREE.Vector3(),
    };
    r.elapsed = 0;
    r.end = end;
    r.pass = pass;
    r.hit = hit;
    if (hit?.anchor) hit.anchor.worldToLocal(r.local.copy(hit.point));
    r.dir.copy(direction);
    r.origin.copy(origin);
    r.muzzle = muzzle;
    r.speed = air ? 335 : 245;
    r.length = air ? 8 : 4;
    r.width = cannon ? .065 : air ? .035 : .014;
    r.flashTime = cannon ? .115 : air ? .077 : .052;
    r.line.quaternion.setFromUnitVectors(axis,r.dir);
    r.line.visible = false;
    const scale = (cannon ? 10 : air ? 6.7 : 1.8)*(.9+.2*Math.random());
    r.flame.position.copy(origin);
    r.flame.quaternion.copy(r.line.quaternion);
    r.flame.rotateY(this.cursor * 2.4);
    r.flame.scale.set(scale,Math.min(scale,end/.21),scale);
    r.offset = Math.min(.035*scale,end*.5);
    r.hot.position.copy(origin).addScaledVector(r.dir,r.offset);
    r.hot.scale.setScalar(Math.min(scale*.024,end*.5));
    r.hot.material.color.setRGB(4,2.4,.74);
    r.flame.visible = r.hot.visible = true;
    r.flame.material.opacity = r.hot.material.opacity = 1;
    r.active = true;
    r.cannon = cannon;
    r.round = round;
  }

  update(dt) {
    this.surface.update(dt);
    for (const r of this.flights) {
      if (!r.active) continue;
      const first = r.elapsed === 0;
      r.elapsed += dt;
      if (r.round) r.end=r.round.end;
      const head = r.round ? r.round.travel : Math.min(r.end,r.elapsed*r.speed);
      const tail = Math.max(0,head-r.length);
      const glow = Math.max(first ? .7 : 0,1-r.elapsed/r.flashTime);
      r.hot.visible = r.flame.visible = glow>0;
      // Recoil and forward flight move the bore, never the fired round.
      if (r.muzzle && glow>0) {
        r.flame.position.copy(r.muzzle());
        r.hot.position.copy(r.flame.position).addScaledVector(r.dir,r.offset);
      } else r.muzzle = null;
      r.hot.material.opacity = r.flame.material.opacity = glow;
      const fade = Math.max(first ? .7 : 0,Math.min(1,1-(r.elapsed-r.end/r.speed)/.028));
      r.line.visible = head>tail && fade>0;
      if (r.line.visible) {
        r.line.material.opacity = fade;
        r.line.position.copy(r.origin).addScaledVector(r.dir,(tail+head)*.5);
        r.line.scale.set(r.width,head-tail,r.width);
      }
      if (r.pass && head >= r.pass.t) {
        this.audio.pass(r.pass);
        r.pass = null;
      }
      if (r.hit && head >= r.end) {
        const hit = r.hit;
        r.hit = null;
        if (hit.anchor) hit.anchor.localToWorld(hit.point.copy(r.local));
        if (hit.material === 'metal') this.audio.panel(hit.point);
        this.surface.impact(hit,false);
        if (r.cannon) this.surface.spawn(core,hit.point,0xff963a,.12,true).m.scale.setScalar(.43);
      }
      r.active = r.line.visible || r.hot.visible || head < r.end;
      if (!r.active) r.round=null;
    }
  }

  dispose() {
    for (const {line,flame,hot} of this.flights) {
      for (const mesh of [line,flame,hot]) {
        mesh.removeFromParent();
        mesh.material.dispose();
      }
    }
    this.flights.length = 0;
    this.surface.dispose();
  }
}
