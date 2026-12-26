import { DynamicDrawUsage, IcosahedronGeometry, InstancedMesh, MeshBasicMaterial,
  Object3D, Vector3 } from '../../libs/three.module.js';
import { audioGraph } from '../audio.js';
import { createImpact } from './impact.js';

// Keep the game and headless tests usable while the HUD is being integrated.
const modules = import.meta.env?.MODE ? import.meta.glob('./direction.js', { eager:true }) : {};
const finite = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);

// The only damage call for an incoming bullet. Measure the actual loss, including
// a vest that absorbed the whole shot and a fatal hit with only a few HP left.
export function takeShot(vitals, amount, feedback, kind, source, point, car = null) {
  const hp = vitals.hp?.(), vest = vitals.armour?.();
  vitals.damage(amount, 'postřelení');
  const damage = Math.max(0, hp - vitals.hp?.()) || 0;
  const armor = Math.max(0, vest - vitals.armour?.()) || 0;
  if (damage || armor) feedback?.hit({ source, point, damage, armor, kind }, car);
  return damage;
}

// WebGPU draws mesh instances. Pack just the live drops into a single draw,
// even under automatic fire. Keep positions in doubles until the upload.
const LIMIT = 24;
function spray(scene, random) {
  const mesh = new InstancedMesh(new IcosahedronGeometry(1, 0),
    new MeshBasicMaterial({ color:0xad0c1a, depthWrite:false }), LIMIT);
  mesh.name = 'Player hit drops';
  mesh.renderOrder = 3; // Depth-test against opaque bodies and vehicles first.
  mesh.instanceMatrix.setUsage(DynamicDrawUsage);
  mesh.frustumCulled = mesh.visible = false;
  mesh.count = 0;
  scene.add(mesh);
  const drops = Array.from({length:LIMIT}, () => ({ p:new Vector3(), v:new Vector3(), life:0 }));
  const axis = new Vector3(), side = new Vector3(), up = new Vector3(0,1,0), pose = new Object3D();
  let next = 0, live = false;

  function burst({point, source, damage}, car) {
    const power = Math.min(1, damage / 40);
    const n = Math.round((car ? 6 : 7) + power * 13);
    if (finite(source)) axis.subVectors(source,point).normalize();
    else axis.set(0,0,0);
    side.crossVectors(axis,up).normalize();
    for (let i=0; i<n; i++) {
      const d = drops[next];
      next = (next+1)%LIMIT;
      d.p.copy(point);
      // Mostly backscatter on the entry side. A few faster drops follow
      // the bullet. Inherit the motion of the seat during a drive-by.
      const speed = (1.3 + power + random()*1.8) * (car ? .58 : 1);
      d.v.copy(axis).multiplyScalar(i%2 ? speed : -1.24*speed);
      // Fan out across the silhouette even when firing straight at the camera.
      d.v.addScaledVector(side,(i%4<2 ? 1 : -1)*(.68+random()*1.55)*(car ? .53 : 1));
      d.v.x += (random()-.5)*1.4;
      d.v.y += .48 + random()*1.95;
      d.v.z += (random()-.5)*1.4;
      d.car = car;
      d.x = car?.x;
      d.z = car?.z;
      d.radius = (.016 + random()*.016) * (i%3 ? .8 : 1.22) * (car ? .69 : 1);
      d.life = (car ? .13 : .21) + random()*.145;
    }
    live = true;
  }
  function update(dt, camera) {
    if (!live) return;
    live = false;
    let count = 0;
    for (const d of drops) {
      if (d.life <= 0) continue;
      d.life -= dt;
      if (d.life <= 0) { d.car = null; continue; }
      live = true;
      if (d.car) {
        d.p.x += d.car.x - d.x;
        d.p.z += d.car.z - d.z;
        d.x = d.car.x;
        d.z = d.car.z;
      }
      d.p.addScaledVector(d.v,dt);
      d.p.y -= 4.9*dt*dt;
      d.v.y -= 9.8*dt;
      // Shrink near the lens so a head hit can never fill the first-person view.
      const eye = camera.position.distanceTo(d.p);
      if (eye < .14) continue;
      const r = Math.min(d.radius, eye*.016) * Math.min(1, d.life*16);
      pose.position.copy(d.p);
      pose.quaternion.setFromUnitVectors(up, axis.copy(d.v).normalize());
      pose.scale.set(r, r*(1.12+Math.min(1.4,d.v.length()*.38)), r);
      pose.updateMatrix();
      mesh.setMatrixAt(count++,pose.matrix);
    }
    mesh.count = count;
    mesh.visible = count > 0;
    if (count) mesh.instanceMatrix.needsUpdate = true;
  }
  function reset() {
    for (const d of drops) { d.life = 0; d.car = null; }
    live = mesh.visible = false;
    mesh.count = 0;
  }
  function dispose() {
    mesh.removeFromParent();
    mesh.dispose();
    mesh.geometry.dispose();
    mesh.material.dispose();
  }
  return { burst, update, reset, dispose };
}

export function createPlayerHitFeedback({scene, enabled = () => true, audio = audioGraph,
  skin, sample, random = Math.random, createDirectionHUD = modules['./direction.js']?.createDirectionHUD} = {}) {
  const hud = createDirectionHUD?.();
  const seen = new WeakSet();
  const voices = new Set();
  const impact = createImpact(random,sample);
  const direction = new Vector3();
  let marked, drops, active = false, disposed = false;

  function stop(voice) {
    voices.delete(voice);
    voice.onended = null;
    voice.stop();
    voice.disconnect();
  }
  function hit(event, car = null) {
    if (disposed || seen.has(event) || !finite(event?.point) || !(event.damage>0 || event.armor>0)) return;
    seen.add(event);
    if (!enabled()) return;
    active = true;
    hud?.hit(event);
    if (scene && event.damage>0) {
      drops ??= spray(scene,random);
      drops.burst(event,car);
      const group = skin?.group();
      if (group && finite(event.source)) {
        if (marked && marked !== group) skin.clearWounds(marked);
        marked = group;
        direction.subVectors(event.point,event.source);
        skin.wound(group,event.point,direction);
      }
    }
    const graph = audio();
    if (!graph) return;
    if (voices.size >= 3) stop(voices.values().next().value);
    const voice = impact(graph,event,!!car);
    voices.add(voice);
    voice.onended = () => { voices.delete(voice); voice.disconnect(); };
    voice.start();
  }
  function update(dt,camera) {
    if (disposed || !active) return;
    if (!enabled()) return reset();
    if (!(dt>0)) return;
    drops?.update(dt,camera);
    hud?.update(dt,camera);
  }
  function reset() {
    if (!active) return;
    active = false;
    for (const voice of voices) stop(voice);
    if (marked) skin.clearWounds(marked);
    marked = null;
    drops?.reset();
    hud?.reset();
  }
  function dispose() {
    if (disposed) return;
    reset();
    disposed = true;
    drops?.dispose();
    hud?.dispose();
  }
  return { hit, update, reset, dispose };
}
