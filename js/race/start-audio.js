import { audioGraph, cachedSound, warmSounds } from '../audio.js';
import { getSettings } from '../settings.js';
import { speedPlayer } from './speed.js';

// Crowd generated with Sound. Czech countdown by Seed Audio 1.5.
const VOICE='dubina/mise/count', FANS='dubina/fans';
function voiced() {
  const {chatVoice,volume}=getSettings();
  return chatVoice!==false && volume>0;
}

// One dry starter cap. A sharp pressure front, short resonant body and
// diffuse noise tail. Independent PRNG so the race never consumes game RNG.
export function starterCap(ctx) {
  const rate=ctx.sampleRate;
  const buffer=ctx.createBuffer(1,Math.round(.28*rate),rate);
  const data=buffer.getChannelData(0);
  let seed=127,low=0;
  for (let i=0;i<data.length;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const noise=seed/2147483648-1,t=i/rate;
    low+=.34*(noise-low);
    const snap=(noise-low)*1.5*Math.exp(-t*150);
    const body=.65*Math.cos(2*Math.PI*(170*t+.97*(1-Math.exp(-t*220))))*Math.exp(-t*53);
    const tail=low*(1.4*Math.exp(-t*35)+.25*Math.exp(-t*17));
    data[i]=Math.tanh(snap+body+tail);
  }
  return buffer;
}

export function startAudio(radio) {
  warmSounds([VOICE,FANS],true);
  const sources=new Set();
  let chant,cheer,cap;
  function tune(car,track) {
    const graph=audioGraph(true);
    if (!track || !graph) return radio.enter(car);
    const local=speedPlayer(graph,track,()=>{
      if (radio.local!==local) return;
      radio.stop(true);
      radio.enter(car);
    });
    radio.playLocal(car,local);
  }
  function connect(graph,node,level) {
    const gain=graph.ctx.createGain();
    gain.gain.value=level;
    node.connect(gain);
    gain.connect(graph.dry);
    sources.add(node);
    node.onended=()=>{
      sources.delete(node);
      gain.disconnect();
      node.disconnect();
      if (node===chant?.node) chant=null;
      if (node===cheer?.node) cheer=null;
    };
    return {node,gain:gain.gain};
  }
  function stopCues() {
    for (const source of sources) {
      source.stop();
      source.disconnect();
    }
    sources.clear();
    chant=cheer=null;
  }
  function sample(graph,buffer,offset,duration,level,loop=false,at=0) {
    if (!buffer) return null;
    const node=graph.ctx.createBufferSource();
    node.buffer=buffer;
    node.loop=loop;
    node.loopEnd=offset+duration;
    const bus=connect(graph,node,level);
    if (loop) node.start(at,offset);
    else node.start(at,offset,duration);
    return bus;
  }
  function crowd(level,celebrate=false,at=0) {
    if (!level) {
      chant?.node.stop(); cheer?.node.stop();
      chant=cheer=null;
      return;
    }
    const graph=audioGraph();
    if (!graph) return;
    const t=graph.ctx.currentTime;
    if (celebrate && !cheer) {
      chant?.node.stop(at); chant=null;
      cheer=sample(graph,cachedSound(FANS),5,4.48,level,false,at);
    }
    if (!cheer && !chant && !celebrate) chant=sample(graph,cachedSound(FANS),0,5,0,true);
    (cheer ?? chant)?.gain.setTargetAtTime(level,t,.06);
  }
  function cue(beat,at) {
    const graph=audioGraph();
    if (!graph) return;
    if (voiced()) sample(graph,cachedSound(VOICE),3-beat,.75,.73,false,at);
    const {ctx}=graph;
    if (!beat) {
      sample(graph,cap,0,cap.duration,.65,false,at);
      crowd(.32,true,at);
      return;
    }
    function pulse(hz,end,vol,length) {
      const osc=ctx.createOscillator();
      const {gain}=connect(graph,osc,0);
      osc.frequency.setValueAtTime(hz,at);
      osc.frequency.exponentialRampToValueAtTime(end,at+length);
      gain.setValueAtTime(0,at);
      gain.linearRampToValueAtTime(vol,at+.008);
      gain.exponentialRampToValueAtTime(.0001,at+length);
      osc.start(at);
      osc.stop(at+length);
    }
    pulse(780,720,.14,.24);
    pulse(142,52,.17,.31);
  }
  return {
    tune,cue,crowd,stopCues,
    begin(at,lead) {
      cap ??= starterCap(audioGraph().ctx);
      radio.local?.start(at,lead);
    },
    through(until) { radio.local?.through(until); },
    resume(elapsed) { radio.local?.resume(elapsed); },
    stop() { stopCues(); radio.local?.stop(); },
    finish() { if (radio.local) radio.stop(true); },
    loading:()=>voiced() && audioGraph() && cachedSound(VOICE)===undefined,
  };
}
