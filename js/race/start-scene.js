import { START, FINISH, distance } from '../../server-city/races/course.js';
import { startTiming, duelTiming, INTRO_MS } from './start-timing.js';
import { audioGraph, initAudio } from '../audio.js';
import { startCamera } from './start-camera.js';
import { raceCrowd } from './start-crowd.js';
import { startAudio } from './start-audio.js';

const clamp=x=>Math.min(1,Math.max(0,x));

export function raceStartScene(scene,world,camera,display,radio) {
  const film=startCamera(camera), crowd=raceCrowd(scene,world), audio=startAudio(radio);
  const clock=startTiming(audio);
  const atGate=new Set();
  let cinematic,launched,arrival,warmUntil,shared,armed;
  function show(text,mode='') {
    if (display.textContent===text && display.dataset.cue===mode) return;
    display.dataset.cue=mode;
    display.textContent=text;
    document.body.classList.toggle('db-film',mode==='film');
  }
  function reset(first) {
    shared=duelTiming(audio);
    armed=null;
    cinematic=first && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    clock.reset(cinematic);
    warmUntil=performance.now()+1200;
    launched=false;
    atGate.clear();
    arrival=-Infinity;
    show('');
  }
  function interrupt() {
    if (!launched) {
      armed?.close('Společný start byl přerušen.');
      armed=null;
      clock.frame(performance.now(),false,true);
      show('');
    } else audio.stopCues();
  }
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) interrupt();
  });
  const ctx=audioGraph(true)?.ctx;
  ctx?.addEventListener('statechange',()=>{
    if (!launched && ctx.state!=='running') interrupt();
  });
  const unlock=document.createElement('button');
  unlock.type='button';
  unlock.className='db-btn db-primary';
  unlock.textContent='Klepni pro zvuk a start';
  unlock.addEventListener('click',initAudio);
  function ready(car,ticketReady,duel) {
    if (document.hidden || document.body.dataset.panelOpen) {
      interrupt();
      return false;
    }
    const now=performance.now();
    // Give the loading curtain and the first city frame time to clear.
    if (document.getElementById('enter-overlay')) return false;
    if (ctx && ctx.state!=='running' && ctx.state!=='closed') {
      if (!unlock.isConnected) {
        interrupt();
        display.dataset.cue='wait';
        display.replaceChildren(unlock);
      }
      return false;
    }
    const waiting=now<warmUntil && audio.loading();
    let prepared=ticketReady && !waiting;
    if (duel && prepared) {
      armed=duel;
      duel.prepare();
    }
    const left=duel?.remaining;
    if (duel) prepared=prepared && left!=null && left<=INTRO_MS+3000 && !duel.closed;
    const sound=audioGraph()?.ctx;
    const frame=duel && prepared ? shared(now,left,sound,cinematic) : clock.frame(now,prepared,false,sound);
    if (cinematic && prepared) film(car,frame);
    if (!prepared) show(duel?.ready ? (left==null?'Čekám na soupeře':'Společný start') : 'Příprava','wait');
    else if (frame.intro) show('Na Dubinu!','film');
    else if (frame.beat===null) show('Příprava','wait');
    if (frame.changed) {
      warmUntil=0;
      if (frame.beat) show(String(frame.beat),String(frame.beat));
      else {
        if (duel && !duel.start(car)) return false;
        armed=null;
        launched=true;
        show('TEĎ!','go');
      }
    }
    const go=launched ? 0 : -(frame.remaining+frame.intro)/1000;
    crowd(START,0,now/1000,go,go<0 ? .54 : 1,car);
    if (go<0) audio.crowd(frame.beat ? .16 : .36);
    return launched;
  }
  function fans(focus,ghosts,ms) {
    if (!launched || document.hidden) return;
    const t=performance.now()/1000, go=Math.max(.001,ms/1000);
    const station=Math.hypot(focus.x-START.x,focus.z-START.z);
    const gate=distance(focus.x,focus.z);
    if (station<115) {
      crowd(START,station,t,go,.25+.75*clamp(2-go*.5),focus);
      audio.crowd(.34*clamp((62-station)/45)*clamp((4.4-go)*2));
    } else if (gate<310) {
      // Read only the positions. A followed ghost is a new arrival even
      // though the player's car has already crossed the line.
      let closest=gate,entering=false,following=false;
      for (const ghost of ghosts) {
        const {pose}=ghost, d=distance(pose.x,pose.z);
        if (pose===focus) following=true;
        closest=Math.min(closest,d);
        if (gate<56 && d<15 && !atGate.has(ghost)) {
          atGate.add(ghost);
          entering=true;
        }
      }
      if (!following && gate<18 && !atGate.has(focus)) {
        atGate.add(focus);
        entering=true;
      }
      if (entering) arrival=t;
      const surge=clamp(2-(t-arrival)*.5);
      const excitement=Math.max(surge,clamp((65-closest)/55));
      crowd(FINISH,gate,t,go,.22+.78*excitement,focus);
      const tail=clamp((4.4-(t-arrival))*.9);
      const gain=atGate.size && closest<28 ? tail : 1;
      audio.crowd((.19+.23*surge)*clamp((90-gate)/65)*gain,entering);
    } else {
      atGate.clear();
      crowd(null);
      audio.crowd(0);
    }
  }
  function finish(aborted) {
    audio.finish();
    if (aborted) {
      launched=false;
      interrupt();
    }
  }
  return {reset,ready,fans,tune:audio.tune,interrupt,finish};
}
