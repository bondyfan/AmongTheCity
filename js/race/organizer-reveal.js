import * as T from 'three';
import { FINISH, distance } from '../../server-city/races/course.js';
import { tilesReady } from '../startplace.js';

// This is a visual receipt only. Never read or edit the return ticket here.
// If the city is reloaded, the boot curtain can key off this same timestamp
// (sessionStorage['atc-dubina-reveal'], milliseconds). A failed return clears it.
const KEY='atc-dubina-reveal';
const live=time=>Number.isSafeInteger(time) && Date.now()>=time && Date.now()-time<120000;
let local=0, pending;
export function markReveal() {
  local=Date.now();
  try { sessionStorage.setItem(KEY,String(local)); } catch {}
}
export function clearReveal() {
  local=0;
  try { sessionStorage.removeItem(KEY); } catch {}
}

export function veil() {
  pending?.remove();
  const layer=document.createElement('div');
  layer.className='db-lens db-race-kicker';
  layer.setAttribute('role','status');
  layer.textContent='Návrat do města';
  document.body.append(layer);
  // Ownership passes across dispose to the first frame back in town. Even a
  // stopped frame loop or a navigation rejected by the browser must uncover it.
  const expiry=setTimeout(remove,15000);
  function remove() {
    clearTimeout(expiry);
    layer.remove();
    if (pending===api) pending=null;
  }
  const api={remove,cover(t) { layer.style.opacity=T.MathUtils.smoothstep(t,0,1); }};
  return pending=api;
}

export function beginCityReveal({scene,world,game,camera,player}) {
  let stamp=local;
  try { stamp=Number(sessionStorage.getItem(KEY)) || local; } catch {}
  clearReveal();
  if (!live(stamp) || location.hash || game.car ||
      (player && distance(player.pos.x,player.pos.z)>24)) {
    pending?.remove();
    return null;
  }

  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  const layer=pending ?? veil();
  layer.cover(1);
  const skip=document.createElement('button');
  skip.type='button';
  skip.className='db-skip db-btn panel';
  skip.textContent='Přeskočit';
  skip.hidden=true;
  document.body.append(skip);
  const pos=new T.Vector3(), aim=new T.Vector3(), rotation=new T.Quaternion();
  let elapsed=0, ready=false, seen=false, done=false, waited=0;
  function dispose() {
    if (done) return;
    done=true;
    clearTimeout(expiry);
    layer.remove();
    skip.remove();
    window.removeEventListener('keydown',key,true);
  }
  const expiry=setTimeout(dispose,15000);
  function key(e) {
    if (e.key!=='Escape') return;
    e.preventDefault();
    e.stopImmediatePropagation();
    dispose();
  }
  window.addEventListener('keydown',key,true);
  skip.addEventListener('click',dispose);
  return {
    get done(){ return done; },
    update(dt) {
      if (done || !(dt>0) || document.hidden) return;
      if (!ready) {
        const {x,z}=FINISH;
        if ((waited+=dt)>9) return dispose();
        if (!seen || document.getElementById('enter-overlay')) return;
        // A city frame has already been presented. Only the optional camera
        // move needs the surrounding tiles, so allow skipping the wait too.
        if (!tilesReady(world.city,x,z,28) || world.terrain?.ready?.(x,z)===false) {
          skip.hidden=false;
          return;
        }
        ready=true;
        skip.hidden=reduced;
      }
      elapsed+=Math.min(.1,dt);
      layer.cover(1-elapsed/(reduced ? .24 : .99));
      if (elapsed>=(reduced ? .24 : 2.85)) dispose();
    },
    compose(view=camera) {
      if (done) return;
      // The first presented frame remains covered. Reject a resume elsewhere
      // before ever moving its camera. Sample the live rig anew on every frame.
      if (distance(view.position.x,view.position.z)>42) return dispose();
      seen=true;
      if (reduced) return;
      pos.copy(view.position);
      rotation.copy(view.quaternion);
      const t=elapsed/2.85;
      const arc=T.MathUtils.smootherstep(t,0,1);
      const y=world.walkY(FINISH.x,FINISH.z);
      aim.set(FINISH.x,y+1.18,FINISH.z);
      const angle=-1.52+.69*arc;
      view.position.set(aim.x+Math.sin(angle)*7.4,y+11.5-6.1*arc,aim.z+Math.cos(angle)*7.4);
      view.lookAt(aim);
      view.position.lerp(pos,arc);
      view.quaternion.slerp(rotation,arc);
      view.updateMatrixWorld();
    },
    dispose,
  };
}
