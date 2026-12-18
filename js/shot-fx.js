import * as THREE from 'three';
import { audioGraph, bulletHitAt, gunshotAt } from './audio.js';

const axis = new THREE.Vector3(0,1,0);
const dot = new THREE.SphereGeometry(1,8,6);
const streak = new THREE.CylinderGeometry(.42,1,1,6);
const brass = new THREE.CylinderGeometry(.006,.006,.023,7);
const chip = new THREE.OctahedronGeometry(1);

// A short pair of metal transients through the same volume bus as the city.
export function actionSound(type) {
  const graph = audioGraph();
  if (!graph) return;
  const { ctx, master } = graph;
  const hz = ({ empty:830, loading:390, loaded:620, equip:510, auto:190, glass:2400 })[type];
  for (let i=0; i<(type === 'empty' ? 1 : 2); i++) {
    const t = ctx.currentTime+i*(type === 'auto' ? .012 : .065);
    const osc = ctx.createOscillator(), gain = ctx.createGain();
    osc.type = type === 'glass' ? 'sine' : 'triangle';
    osc.frequency.setValueAtTime(hz*(1+i*.7),t);
    osc.frequency.exponentialRampToValueAtTime(hz*.28,t+.053);
    gain.gain.setValueAtTime(.13,t);
    gain.gain.exponentialRampToValueAtTime(.0001,t+(type === 'glass' ? .22 : .058));
    osc.connect(gain); gain.connect(master);
    osc.start(t); osc.stop(t+.24);
    osc.onended = () => { osc.disconnect(); gain.disconnect(); };
  }
}

export class ShotFx {
  constructor(scene) {
    this.scene = scene;
    this.pool = [];
    this.cursor = 0;
  }
  spawn(geometry, p, color, ttl, hot = false) {
    const i = this.cursor++ % 80;
    let r = this.pool[i];
    if (!r) {
      const m = new THREE.Mesh(geometry,new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,toneMapped:false}));
      this.scene.add(m);
      r = this.pool[i] = {m,v:new THREE.Vector3()};
    }
    const {m,v} = r;
    m.geometry = geometry;
    m.position.copy(p);
    m.rotation.set(0,0,0);
    m.visible = true;
    m.material.color.setHex(color).multiplyScalar(hot ? 3 : 1);
    m.material.opacity = 1;
    m.material.blending = hot ? THREE.AdditiveBlending : THREE.NormalBlending;
    r.life = r.ttl = ttl;
    v.set(0,0,0);
    return r;
  }

  fire(start,end,auto,yaw) {
    gunshotAt(start.x,start.z,auto ? .69 : .91);
    if (auto) actionSound('auto');
    const dir = new THREE.Vector3().subVectors(end,start), len = dir.length();
    if (len < .025) return;
    dir.normalize();
    const line = this.spawn(streak,start,0xffcd6b,.065,true).m;
    line.position.addScaledVector(dir,len/2);
    line.scale.set(.008,len,.008);
    line.quaternion.setFromUnitVectors(axis,dir);
    const flash = this.spawn(dot,start,0xffa52f,.065,true).m;
    flash.scale.set(.062,.21,.062);
    flash.quaternion.copy(line.quaternion);
    const shell = this.spawn(brass,start,0xe3aa52,.46);
    shell.m.position.addScaledVector(dir,auto ? -.48 : -.15);
    shell.m.scale.setScalar(1);
    shell.v.set(1.7*Math.cos(yaw),1+Math.random(),-1.7*Math.sin(yaw));
  }

  impact(hit, melee) {
    const {point:p,kind,direction:d} = hit;
    const metal = kind === 'car' || kind === 'pole', glass = kind === 'light';
    bulletHitAt(p.x,p.z,metal || glass,melee ? .6 : 1);
    if (glass) actionSound('glass');
    for (let i=0; i<(glass ? 12 : melee ? 3 : 6); i++) {
      const hot = glass || metal;
      const r = this.spawn(chip,p,hot ? 0xffc258 : kind === 'door' ? 0xb58456 : 0xb9b5ad,.16+Math.random()*.18,hot);
      const s = .009+Math.random()*.016;
      r.m.scale.set(s,hot ? s*3 : s,s);
      r.v.set(Math.random()*2-1-d.x, Math.random()*2-d.y, Math.random()*2-1-d.z);
      if (hot) r.v.multiplyScalar(2);
    }
    if (!melee && ['solid','wall','ground','tree'].includes(kind)) {
      const mark = this.spawn(dot,p,0x231e19,8);
      mark.m.scale.setScalar(.024);
    }
  }

  update(dt) {
    for (const r of this.pool) {
      if (!r.m.visible) continue;
      r.life -= dt;
      if (r.life <= 0) { r.m.visible = false; continue; }
      r.m.material.opacity = Math.min(1,r.life/r.ttl*1.35);
      if (r.m.geometry === chip || r.m.geometry === brass) {
        r.m.position.addScaledVector(r.v,dt);
        r.v.y -= 9.81*dt;
        r.m.rotation.x += 21*dt;
        r.m.rotation.z += 13*dt;
      }
    }
  }
}
