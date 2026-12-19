import { CAPE_PADS } from '../cape/site.js';
import { launchSite } from './vehicle.js';
import { entryAt } from './profile.js';

function release(input) {
  input.keys.clear();
  input.mouse.right=false;
  input.cancelCombat();
  input.takeDrag(); input.takeWheel();
  input.touch.mx=input.touch.mz=0;
  input.touchBlock=input.touchAttack=false;
}

export function installSpaceflight(host) {
  const {scene, player, input, hint}=host;
  const sites=CAPE_PADS.map(p=>launchSite(p,scene));
  let trip=null;
  const atLift=()=>{
    const pad=entryAt(CAPE_PADS, player);
    return pad && sites.find(s=>s.pad===pad);
  };
  function close() {
    if(!trip) return;
    const saved=trip;
    trip=null;
    saved.controller.abort();
    saved.flight?.dispose();
    release(input);
    player.mesh.visible=saved.visible;
    if(saved.locked && input.mouseLook && !document.hidden)
      host.renderer.domElement.requestPointerLock()?.catch(()=>{});
  }
  function failed(e) {
    close();
    console.warn('Spaceflight',e);
    hint('Let se nepodařilo načíst. Zůstáváš u výtahu.');
  }
  function board() {
    const site=atLift();
    if(!site || trip) return false;
    release(input);
    const controller=new AbortController(), {signal}=controller;
    const locked=!!document.pointerLockElement;
    if(locked) document.exitPointerLock();
    trip={controller,locked,visible:player.mesh.visible};
    player.speed=0;
    player.mesh.visible=false;
    const key=e=>{
      if(e.metaKey || e.ctrlKey || e.altKey || e.code==='F12') return;
      e.stopImmediatePropagation();
      if(e.code!=='Tab') e.preventDefault();
      if(e.repeat) return;
      if(e.code==='Escape' && e.type==='keydown') close();
      else trip?.flight?.key(e);
    };
    window.addEventListener('keydown',key,{signal,capture:true});
    window.addEventListener('keyup',key,{signal,capture:true});
    window.addEventListener('pagehide',close,{signal});
    import('./mission.js').then(({mission})=>{
      if(!signal.aborted) trip.flight=mission(host,site,signal,close);
    }).catch(e=>{if(!signal.aborted) failed(e);});
    return true;
  }
  return {
    board,
    hint() {
      const m=atLift()?.mission;
      return m ? '<kbd>E</kbd> Výtahem do kabiny · '+m.name+' · '+m.cabin : '';
    },
    get active() { return !!trip; },
    get state() { return trip?.flight?.state ?? null; },
    frame(dt) {
      try { trip?.flight?.frame(dt); }
      catch(e) { failed(e); }
    },
  };
}
