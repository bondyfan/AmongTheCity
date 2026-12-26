import { audioGraph, cachedSound, warmSounds } from '../audio.js';

// New recordings for this race. Crowd generated with Sound. Czech PA made
// with Piper, Kasandra by Ondřej Šimek (CC BY 4.0), trimmed, layered and EQ'd.
// https://huggingface.co/ondrazarici/Cassandra-Kasandra-piper-cz
// https://creativecommons.org/licenses/by/4.0/
const VOICE='dubina/count', FANS='dubina/fans';

export function startAudio() {
  warmSounds([VOICE,FANS],true);
  const sources=new Set();
  let chant,cheer;
  function connect(graph,node,level) {
    const gain=graph.ctx.createGain();
    gain.gain.value=level;
    node.connect(gain);
    // Keep the PA intelligible through the windshield. Both game buses
    // follow setVolume, including changes while a cue is already sounding.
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
  function stop() {
    for (const source of sources) {
      source.stop();
      source.disconnect();
    }
    sources.clear();
    chant=cheer=null;
  }
  function sample(graph,name,offset,duration,level,loop=false) {
    const buffer=cachedSound(name);
    if (!buffer) return null;
    const node=graph.ctx.createBufferSource();
    node.buffer=buffer;
    node.loop=loop;
    node.loopEnd=offset+duration;
    const bus=connect(graph,node,level);
    if (loop) node.start(0,offset);
    else node.start(0,offset,duration);
    return bus;
  }
  function crowd(level,celebrate=false) {
    if (!level) {
      chant?.node.stop(); cheer?.node.stop();
      chant=cheer=null;
      return;
    }
    const graph=audioGraph();
    if (!graph) return;
    const t=graph.ctx.currentTime;
    if (celebrate && !cheer) {
      chant?.node.stop(); chant=null;
      cheer=sample(graph,FANS,5,4.48,level);
    }
    if (!cheer && !chant && !celebrate) chant=sample(graph,FANS,0,5,0,true);
    (cheer ?? chant)?.gain.setTargetAtTime(level,t,.06);
  }
  function cue(beat) {
    const graph=audioGraph();
    if (!graph) return;
    sample(graph,VOICE,3-beat,.75,.73);
    // A short transponder chirp and a low pressure pulse. The starting
    // signal is higher, wider and held an extra quarter of a second.
    const {ctx}=graph, now=ctx.currentTime;
    function pulse(hz,end,vol,length) {
      const osc=ctx.createOscillator();
      const {gain}=connect(graph,osc,0);
      osc.frequency.setValueAtTime(hz,now);
      osc.frequency.exponentialRampToValueAtTime(end,now+length);
      gain.setValueAtTime(0,now);
      gain.linearRampToValueAtTime(vol,now+.008);
      gain.exponentialRampToValueAtTime(.0001,now+length);
      osc.start(now);
      osc.stop(now+length);
    }
    pulse(beat ? 780 : 1490,beat ? 720 : 1460,beat ? .14 : .18,beat ? .24 : .57);
    pulse(beat ? 142 : 186,52,beat ? .17 : .24,beat ? .31 : .63);
  }
  // An unavailable file is cached as null. Never hold the race for it.
  const loading=()=>audioGraph() && cachedSound(VOICE)===undefined;
  return {cue,crowd,stop,loading};
}
