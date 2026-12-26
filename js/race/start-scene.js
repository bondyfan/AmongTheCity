import { START, FINISH, distance } from '../../server-city/races/course.js';
import { INTRO_MS, startTiming } from './start-timing.js';
import { startCamera } from './start-camera.js';
import { raceCrowd } from './start-crowd.js';
import { startAudio } from './start-audio.js';

const clamp=x=>Math.min(1,Math.max(0,x));

export function raceStartScene(scene,world,camera,display) {
  const clock=startTiming(), film=startCamera(camera), crowd=raceCrowd(scene,world), audio=startAudio();
  const atGate=new Set();
  let cinematic,launched,arrival,warmUntil;
  function show(text,mode='') {
    if (display.textContent===text && display.dataset.cue===mode) return;
    display.dataset.cue=mode;
    display.textContent=text;
    document.body.classList.toggle('db-film',mode==='film');
  }
  function reset(first) {
    audio.stop();
    cinematic=first && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    clock.reset(cinematic);
    warmUntil=first ? performance.now()+(cinematic ? INTRO_MS : 0)+1200 : 0;
    launched=null;
    atGate.clear();
    arrival=-Infinity;
    show('');
  }
  function interrupt() {
    audio.stop();
    if (launched===null) {
      clock.frame(performance.now(),false,true);
      show('');
    }
  }
  document.addEventListener('visibilitychange',()=>{
    if (document.hidden) interrupt();
  });
  function ready(car,ticketReady) {
    if (document.hidden || document.body.dataset.panelOpen) {
      interrupt();
      return false;
    }
    const now=performance.now();
    // Give the loading curtain and the first city frame time to clear.
    if (document.getElementById('enter-overlay')) return false;
    const waiting=now<warmUntil && audio.loading();
    const frame=clock.frame(now,ticketReady && !waiting,false);
    if (cinematic) film(car,frame);
    if (frame.intro) show('Na Dubinu!','film');
    else if (frame.beat===null) show('Příprava','wait');
    if (frame.changed) {
      warmUntil=0;
      audio.cue(frame.beat);
      if (frame.beat) show(String(frame.beat),String(frame.beat));
      else {
        launched=now;
        show('TEĎ!','go');
      }
    }
    const go=launched===null ? -frame.remaining/1000 : 0;
    crowd(START,0,now/1000,go,go<0 ? .54 : 1,car);
    audio.crowd(go===0 ? .32 : frame.beat ? .16 : .36,go===0);
    return launched!==null;
  }
  function fans(focus,ghosts) {
    if (launched===null || document.hidden) return;
    const t=performance.now()/1000, go=t-launched/1000;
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
  return {reset,ready,fans};
}
