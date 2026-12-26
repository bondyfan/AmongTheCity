import { audioGraph, cachedSound, warmSounds } from '../audio.js';
import { WALK } from '../config.js';
import { Stride } from './stride.js';
import { ShoeSurface } from './surface.js';

// One mono Sound recording bank. Each row has seven individual contacts,
// soft to firm. Each 420 ms slot includes its own attack and tail guards.
export const BANK='steps/soles';
export const ROWS=['leaves','needles','earth','grass','gravel','mud','water','snow','hard'];
const level=[.56,.60,.54,.55,.57,.53,.58,.54,.42];
const clamp=x=>Math.max(0,Math.min(1,x));

export class Variations {
  history=ROWS.map(()=>[]);
  choose(material,speed,random=Math.random) {
    const row=ROWS.indexOf(material), recent=this.history[row];
    const run=clamp((speed-WALK.walk)/(WALK.jog-WALK.walk));
    const sprint=clamp((speed-WALK.jog)/(WALK.sprint-WALK.jog));
    const weight=clamp(speed/WALK.walk);
    // Favour a harder take as the foot loads, retaining overlap between
    // paces and the last three choices even across a change of ground.
    const start=Math.round(2*run);
    const choices=[];
    for (let i=start;i<start+5;i++) if (!recent.includes(i)) choices.push(i);
    const take=choices[Math.floor(random()*choices.length)];
    recent.unshift(take);
    if (recent.length>3) recent.pop();
    const rate=.975+.13*run+.085*sprint+.105*(random()-.5);
    const gain=level[row]*(.48+.52*weight+.26*run+.1*sprint)*(.93+.14*random());
    return { offset:(row*7+take)*.42, rate, gain, release:.38-.095*run-.075*sprint };
  }
}

export function playStep(graph,buffer,sample,pan) {
  const {ctx,master}=graph, now=ctx.currentTime;
  const src=ctx.createBufferSource(), gain=ctx.createGain(), stereo=ctx.createStereoPanner?.();
  src.buffer=buffer;
  src.playbackRate.value=sample.rate;
  const end=now+Math.min(sample.release,.4/sample.rate);
  gain.gain.value=sample.gain;
  gain.gain.setValueAtTime(sample.gain,end-.085);
  gain.gain.linearRampToValueAtTime(0,end);
  src.connect(gain);
  if (stereo) {
    stereo.pan.value=pan;
    gain.connect(stereo);
    stereo.connect(master);
  } else gain.connect(master);
  src.onended=()=>{ src.disconnect(); gain.disconnect(); stereo?.disconnect(); };
  src.start(now,sample.offset,.41);
  src.stop(end);
}

export class Footsteps {
  stride=new Stride();
  ground=new ShoeSurface();
  variations=new Variations();
  elapsed=1;
  lastTime=-Infinity;

  update(dt,p,world,climate,room,ear,enabled) {
    if (enabled && !this.warmed) {
      warmSounds([BANK],true);
      this.warmed=true;
    }
    this.elapsed+=dt;
    const hit=this.stride.update(dt,p,enabled);
    if (!hit) return;
    // Never queue a late footfall behind a fetch or bunch up missed steps
    // when several physics ticks catch up in one audio render quantum.
    const graph=audioGraph(), buffer=cachedSound(BANK);
    if (!buffer || !graph || graph.ctx.currentTime-this.lastTime<.085) return;
    const material=this.ground.at(world,p,hit,climate,room,this.elapsed);
    this.elapsed=0;
    this.lastTime=graph.ctx.currentTime;
    const sample=this.variations.choose(material,hit.speed);
    if (room) sample.gain*=.78;
    if (material==='leaves') {
      sample.gain*=1-.24*climate.wet;
      sample.rate*=1-.08*climate.wet;
    }
    const facing=-ear.z*Math.cos(p.heading)-ear.x*Math.sin(p.heading);
    playStep(graph,buffer,sample,(hit.side ? .13 : -.13)*facing);
  }
}

export const footsteps=new Footsteps();
