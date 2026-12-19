import { audioGraph } from '../audio.js';
import { smooth } from './profile.js';

// Share the game's dry bus (including mute). Only duck the outside world.
export function flightSound(m) {
  const graph=audioGraph(true);
  if(!graph) return { update(){},dispose(){} };
  const {ctx,master,dry}=graph;
  // The street gain can still be fading back after a rapid re-entry.
  const volume=dry.gain.value;
  master.gain.setTargetAtTime(0,ctx.currentTime,.25);
  const mix=ctx.createGain();
  mix.gain.value=.73;
  mix.connect(dry);
  const buffer=ctx.createBuffer(2,ctx.sampleRate*3,ctx.sampleRate);
  for(let i=0;i<2;i++) {
    const data=buffer.getChannelData(i);
    for(let j=0;j<data.length;j++) data[j]=Math.random()*2-1;
  }
  const sources=[];
  function loop(hz,osc) {
    const src=osc?ctx.createOscillator():ctx.createBufferSource();
    const gain=ctx.createGain();
    let frequency;
    if(osc) {
      src.type=osc;frequency=src.frequency;
      src.connect(gain);
    } else {
      src.buffer=buffer;src.loop=true;
      const filter=ctx.createBiquadFilter();filter.type='lowpass';filter.Q.value=1.3;
      frequency=filter.frequency;
      src.connect(filter);filter.connect(gain);
    }
    frequency.value=hz;
    gain.gain.value=0;gain.connect(mix);src.start();sources.push(src);
    return (v,f=hz)=>{
      frequency.setTargetAtTime(f,ctx.currentTime,.08);
      gain.gain.setTargetAtTime(v,ctx.currentTime,.052);
    };
  }
  const rumble=loop(145),hiss=loop(2100),resonance=loop(49,'triangle'),fan=loop(110,'sine');
  function cue(hz,v,length,noise=false) {
    const t=ctx.currentTime,g=ctx.createGain();
    const src=noise?ctx.createBufferSource():ctx.createOscillator();
    if(noise) {
      src.buffer=buffer;
      const lp=ctx.createBiquadFilter(); lp.frequency.value=hz;
      src.connect(lp);lp.connect(g);
    } else {
      src.frequency.value=hz;src.connect(g);
    }
    g.gain.setValueAtTime(.0001,t);
    g.gain.linearRampToValueAtTime(v,t+.012);
    g.gain.exponentialRampToValueAtTime(.0001,t+length);
    g.connect(mix);src.start(t);src.stop(t+length+.01);
  }
  let previous=-20,seated=false;
  return {
    update(f) {
      const {t,h,thrust,view}=f,inside=view==='cabin';
      const moving=f.phase==='lift';
      const air=Math.exp(-h/12500);
      const pressure=thrust*(inside?.57+.26*air:air)*(m.heavy && t<m.side?1.13:1);
      const load=pressure*(t<m.core?1:.48);
      const wind=air*smooth(0,12,t);
      rumble(load*1.6+(moving?.15:0),inside?123:267);
      hiss(load*(inside?.078:.24)+wind*.17+(inside?.014:0),inside?848:3100);
      resonance(load*(.13+.024*Math.sin(t*46))+(moving?.034:0),moving?89:43+11*thrust);
      fan(inside?.009:0,117+thrust*6);
      if(f.phase==='seat' && !seated) {cue(765,.35,.3,true);seated=true;}
      if(f.phase==='countdown' && Math.floor(t)!==Math.floor(previous)) cue(t>=-3?980:710,.056,.16);
      for(const when of [0,m.side,m.core,m.cutoff]) if(previous<when && t>=when && (inside || air>.4)) {
        cue(245,.94,.52,true);cue(61,.145,.45);
      }
      if(t>=m.orbit && previous<m.orbit && inside) cue(1230,.03,.35);
      previous=t;
    },
    dispose(){
      master.gain.setTargetAtTime(volume,ctx.currentTime,.1);
      mix.gain.setTargetAtTime(0,ctx.currentTime,.012);
      for(const src of sources) src.stop(ctx.currentTime+.07);
    },
  };
}
