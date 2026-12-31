import { CHUNK } from '../config.js';
import { REGIONS } from '../regions.js';
import { outside } from '../varin/backdrop.js';
import { HospitalLoad as DestinationLoad, showHospitalLoad as showDestination } from '../hospital-pardubice/preload.js';
import { SITE, START, LIMIT, GATE, junction } from './course.js';

// Keep the far turns, pits and the public junction in the ordinary full-detail
// stream even on a short view setting. Never replace a different activity's hold.
export function holdCircuit(world) {
  if(world._streamHold)throw Error('Probíhá jiný přesun.');
  const cells=new Map();
  const first=Math.floor((SITE.z+junction(GATE)-8)/CHUNK);
  for(let cx=Math.floor((SITE.x-LIMIT.x)/CHUNK);cx<=Math.floor((SITE.x+LIMIT.x)/CHUNK);cx++) {
    for(let cz=first;cz<=Math.floor((SITE.z+LIMIT.z)/CHUNK);cz++) {
      if((cz+1)*CHUNK<SITE.z-LIMIT.z && Math.abs((cx+.5)*CHUNK-SITE.x-GATE)>CHUNK/2+12)continue;
      cells.set(cx+','+cz,{cx,cz,lod:'full',ring:Math.max(
        Math.abs(cx-Math.floor(START.x/CHUNK)),Math.abs(cz-Math.floor(START.z/CHUNK)))});
    }
  }
  // Keep the near ortho tier across the entire lap, including at speed.
  const photos=world.mats?.ortho?.holdTiles?.(cells,[SITE]);
  const ticket={cells};
  world._streamHold=ticket;
  return {
    ready() {
      if(!world.circuit || world._streamHold!==ticket)return false;
      for(const key of cells.keys()) {
        if(world._detail.get(key)!=='full' || !world._hadTerrain.get(key) ||
            world._stale.has(key) || world._inflight.get(key)?.stale)return false;
      }
      return !photos?.status().pending.length && !world.mats.ortho?.pendingInView(SITE,5);
    },
    release() {
      photos?.release();
      if(world._streamHold===ticket)delete world._streamHold;
    },
  };
}

// The menu drawing uses the Czech grid with Pardubice at (435,185).
// Its static marker is hidden for transfers only.
function markDestination(splash,point) {
  const map=splash.querySelector('.load-country');
  map.querySelector('img').src+='#load-marker';
  if(point.region && point.region!=='cz') {
    map.classList.add('td-abroad');
    return;
  }
  map.style.setProperty('--td-x',(435+.00165*point.x)/8+'%');
  map.style.setProperty('--td-z',(185+.00166*point.z)/4.559+'%');
}

export function showTransfer(splash,point,back,cancel,boot) {
  const load=new DestinationLoad(), screen=document.createElement('div');
  let destination;
  const events=new AbortController(), {signal}=events;
  screen.className='hospital-return td-transfer';
  const cover=document.createElement('div');
  cover.className='destination';
  cover.setAttribute('role','status');
  cover.textContent=back?'Načítám autosalon…':'Načítám Autodrom Brno…';
  screen.append(cover);
  const place=REGIONS[point.region]?.name;
  showDestination(cover,splash,back?'Návrat do autosalonu'+(place?' · '+place:''):'Autodrom Brno',load);
  if(splash) {
    markDestination(splash,point);
    if(boot) {
      const progress=load.onProgress;
      boot.onProgress=n=>progress(Math.floor(.85*n));
      boot.onProgress(boot.progress());
      load.onProgress=n=>progress(85+Math.floor(.15*n));
    }
    if(cancel) {
      splash.querySelector('.menu-retry').remove();
      const button=document.createElement('button');
      button.type='button';
      button.textContent='Zpět do autosalonu';
      button.addEventListener('click',cancel,{signal});
      splash.append(button);
      outside(splash,el=>el===splash,cancel,signal);
      window.addEventListener('keydown',e=>{
        if(e.key!=='Escape' || e.repeat)return;
        e.preventDefault();
        e.stopImmediatePropagation();
        cancel();
      },{capture:true,signal});
    } else {
      // Reloading the page here would lose progress since the last save.
      const retry=splash.querySelector('.menu-retry');
      retry.textContent='Načíst okolí znovu';
      retry.addEventListener('click',e=>{
        e.preventDefault();
        if(!destination)return;
        destination.terrain.ensure(point.x,point.z,1200,{prefetch:true});
        destination.city.ensureTiles(point.x,point.z,1200).catch(console.error);
      },{signal});
    }
  }
  document.body.append(screen);
  return {
    point,back,
    update(world,grass,visible,complete) {
      destination=world;
      if(boot)boot.onProgress=null;
      // Wait for this eye's foreground, including any refill after a late
      // road bake. Winter and profiles without grass publish enabled=false.
      load.update(world,point,visible && complete && (!grass?.enabled || grass.ready));
    },
    present(graphics,drawn) {
      if(graphics.active!=='webgpu' || !drawn)return false;
      load.present(graphics,drawn);
      return load.revealed;
    },
    dispose() {
      if(boot)boot.onProgress=null;
      events.abort();
      screen.remove();
    },
  };
}
