import { audioGraph, cachedSound, warmSounds } from '../audio.js';
import { getSettings } from '../settings.js';

// Seed Audio 1.5, Czech organizer. Paid and free endings share the opening.
const VOICE='dubina/mise/respect';
export const SPEAK=2.84, PASS=SPEAK+3.68;
export const clapPeriod=i=>.298+.016*((i*17)%9);
export const reaction=i=>.06+.052*((i*5)%9);

// Three short pressure bursts per strike, a hollow palm resonance and
// two quieter reflections. Local noise keeps the traffic seed untouched.
function clap(ctx,index) {
  const hz=ctx.sampleRate;
  const buffer=ctx.createBuffer(1,Math.ceil(.17*hz),hz);
  const a=buffer.getChannelData(0);
  let seed=8141+index,low=0,mid=0;
  const tone=840+93*index;
  for (let i=0;i<a.length;i++) {
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    const t=i/hz, n=seed/2147483648-1;
    low+=.11*(n-low);
    mid+=.64*(n-mid);
    const contact=Math.exp(-94*t)+.85*Math.exp(-300*Math.abs(t-.005))+.58*Math.exp(-236*Math.abs(t-.012));
    const air=.32*Math.sin(2*Math.PI*t*tone)*Math.exp(-t*142);
    a[i]=Math.tanh((mid-low)*(1.55*contact+.48*Math.exp(-t*28))+air);
    if (t>.027) a[i]+=.19*a[i-Math.floor(hz*.027)];
    if (t>.057) a[i]+=.12*a[i-Math.floor(hz*.057)];
  }
  return buffer;
}

export function celebrationSound(paid) {
  warmSounds([VOICE,'dubina/fans','paper_exchange'],true);
  const active=new Set(), hits=[];
  let voice, cheer, paper, spoken=0, last=-1, stopped=false;
  function cut(bus) {
    if (!active.delete(bus)) return;
    bus.node.onended=null;
    bus.node.stop();
    bus.node.disconnect();
    bus.pan?.disconnect();
    bus.gain.disconnect();
  }
  function play(graph,buffer,volume,offset=0,duration=buffer?.duration,side=0,pitch=1) {
    if (!buffer || offset>=buffer.duration || duration<=0) return;
    const {ctx}=graph, node=ctx.createBufferSource(), gain=ctx.createGain();
    const pan=side && ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    node.buffer=buffer;
    node.playbackRate.value=pitch;
    gain.gain.value=volume;
    if (pan) { pan.pan.value=side; node.connect(pan); pan.connect(gain); }
    else node.connect(gain);
    gain.connect(graph.dry);
    const bus={node,gain,pan};
    active.add(bus);
    node.onended=()=>cut(bus);
    node.start(0,offset,duration);
    return bus;
  }
  function quiet() {
    for (const bus of active) cut(bus);
    voice=cheer=null;
    spoken=0;
  }
  function visibility() { if (document.hidden) quiet(); }
  document.addEventListener('visibilitychange',visibility);
  function step(t) {
    const graph=audioGraph(), settings=getSettings();
    if (!graph || stopped || settings.volume===0 || document.hidden) {
      quiet();
      last=t;
      return 0;
    }
    if (!cheer && t<2.8) cheer=play(graph,cachedSound('dubina/fans'),.27,5+t,4.38-t);
    if (cheer) cheer.gain.gain.setTargetAtTime(t>SPEAK-.35 ? .046 : .27,graph.ctx.currentTime,.12);
    if (t<6.4) {
      for (let i=0;i<16;i++) {
        const beat=clapPeriod(i), start=reaction(i);
        if (t<start || Math.floor((t-start)/beat)===Math.floor((last-start)/beat)) continue;
        const sample=hits[i%5] ??= clap(graph.ctx,i%5);
        const level=(i%3===0 ? .26 : .16)*(t<2.55 ? 1 : .24)*Math.min(1,6.4-t);
        play(graph,sample,level,0,sample.duration,i%2 ? .56 : -.58,.93+.05*(i%4));
      }
    }
    last=t;
    if (paid && !paper && t>=PASS-.13 && t<PASS+.26) paper=play(graph,cachedSound('paper_exchange'),.54);
    const time=t-SPEAK;
    const end=paid ? 4.28 : 3.42;
    if (time<0 || time>end || settings.chatVoice===false) {
      cut(voice);
      spoken=0;
      return 0;
    }
    const take=time<2.27 ? 1 : 2;
    const offset=time+(!paid && take===2 ? 2.42 : 0);
    const bank=cachedSound(VOICE);
    if (spoken!==take && bank) {
      cut(voice);
      voice=play(graph,bank,1.08,offset,(take===1 ? 2.27 : end)-time);
      if (voice) spoken=take;
    }
    if (!bank) return .4+.26*Math.sin(time*29);
    const samples=bank.getChannelData(0);
    let sum=0, count=0;
    for (let i=Math.floor(offset*bank.sampleRate);i<samples.length && count<80;i+=7,count++)
      sum+=samples[i]*samples[i];
    return Math.min(1,Math.sqrt(sum/Math.max(1,count))*6);
  }
  return {
    step,
    stop() {
      stopped=true;
      quiet();
      hits.length=0;
      document.removeEventListener('visibilitychange',visibility);
    },
  };
}
