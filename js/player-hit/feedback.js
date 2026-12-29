import { Vector3 } from '../../libs/three.module.js';
import { HitDrops } from '../hit-drops.js';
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

function spray(scene, random) {
  const drops = new HitDrops(scene,'Player hit drops',24);
  const axis = new Vector3(), side = new Vector3(), up = new Vector3(0,1,0);

  function burst({point, source, damage}, car) {
    const power = Math.min(1, damage / 40);
    const n = Math.round((car ? 5 : 6) + power * 6);
    if (finite(source)) axis.subVectors(source,point).normalize();
    else axis.set(0,0,0);
    side.crossVectors(axis,up).normalize();
    for (let i=0; i<n; i++) {
      const radius = (.0045 + random()*.006) * (car ? .69 : 1);
      const d = drops.take(radius,(car ? .13 : .21) + random()*.145,car);
      d.p.copy(point);
      // Mostly backscatter on the entry side. A few faster drops follow
      // the bullet. Inherit the motion of the seat during a drive-by.
      const speed = (1.05 + power*.7 + random()*1.5) * (car ? .58 : 1);
      d.v.copy(axis).multiplyScalar(i%2 ? speed : -1.08*speed);
      // Fan out across the silhouette even when firing straight at the camera.
      d.v.addScaledVector(side,(i%4<2 ? 1 : -1)*(.52+random()*1.25)*(car ? .53 : 1));
      d.v.x += (random()-.5)*1.4;
      d.v.y += .48 + random()*1.95;
      d.v.z += (random()-.5)*1.4;
    }
  }
  return { burst, update:(dt,camera)=>drops.update(dt,camera),
    reset:()=>drops.reset(), dispose:()=>drops.dispose() };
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
