import { Vector3 } from 'three';
import { audioGraph, cachedSound, gainAt, panAt, warmSounds } from './audio.js';
import { PoliceMegaphone } from './police-megaphone.js';
import { breakCarPart } from './shot-car.js';
import { segment, trace } from './foot-trace.js';
import { tyreFoot } from './tyre-footprint.js';

// This channel belongs to the scene alone. A real stop order can cut it
// short without the NPC voices ever cancelling a warning to the player.
export class PursuitAudio {
  constructor({voiceEnabled}) {
    this.enabled = voiceEnabled ?? (()=>true);
    this.speaker = new PoliceMegaphone();
  }

  prepare() {
    if (this.enabled()) warmSounds(['voice_police_driver_stop'],true);
    warmSounds(['atc_p12','hit_flat','tyre_leak']);
  }

  prepareCheck(lines) {
    if (this.enabled()) warmSounds(lines.map(l=>l.name),true);
  }

  loading(lines) {
    if (!this.enabled() || audioGraph()?.ctx.state!=='running') return false;
    const pending=lines.filter(l=>cachedSound(l.name)===undefined);
    if (pending.length) this.prepareCheck(pending);
    return pending.length>0;
  }

  elapsed() {
    if (this.voice && this.line?.ctx.state==='running') return this.line.ctx.currentTime-this.line.start;
  }

  // Read a short span of the actual voice, before distance attenuation.
  level() {
    if (!this.voice || !this.line) return;
    const {ctx,start}=this.line, clip=this.voice.buffer;
    const a=clip.getChannelData(0), i=Math.floor((ctx.currentTime-start)*clip.sampleRate);
    let sum=0;
    for (let j=i;j<i+768 && j<a.length;j+=4) sum+=a[j]*a[j];
    return Math.sqrt(sum/192)*1.8;
  }

  say(name,actor,speaker) {
    const graph = audioGraph();
    const clip = cachedSound(name);
    this.stop();
    if (!graph || graph.ctx.state!=='running' || !clip || !this.enabled() || globalThis.document?.hidden) return;
    const {ctx,exterior} = graph;
    const pan = ctx.createStereoPanner(), gain = ctx.createGain();
    this.line = {actor,speaker,pan,gain,ctx,start:ctx.currentTime,end:ctx.currentTime+clip.duration+.5};
    gain.gain.value = 0;
    gain.connect(pan).connect(exterior);
    this.update();
    if (speaker) this.speaker.play({ctx,master:gain},clip,1);
    else {
      const source = this.voice = ctx.createBufferSource();
      source.buffer = clip;
      source.connect(gain);
      source.onended = () => source.disconnect();
      source.start();
    }
  }

  update() {
    if (!this.line) return;
    const {actor:{x,z},speaker,pan,gain,ctx,end} = this.line;
    const now = ctx.currentTime;
    if (now>=end || ctx.state!=='running' || !this.enabled() || globalThis.document?.hidden) return this.stop();
    pan.pan.setTargetAtTime(panAt(x,z),now,.035);
    gain.gain.setTargetAtTime(gainAt(speaker ? .89 : .64,x,z,speaker ? 115 : 52),now,.04);
  }

  stop() {
    this.speaker.stop();
    this.voice?.stop();
    this.line?.gain.disconnect();
    this.line?.pan.disconnect();
    this.line = this.voice = null;
  }
}

// Trace from the passenger window to the exposed rubber. No player-weapon
// events or generic damage callbacks: only an actual rear tyre hit counts.
export function shootTyre({police,player,world,peds},patrol,car) {
  const fire = police.gunfire;
  if (!car.wheels?.[3] || !fire?.cars || Math.cos(patrol.heading-car.heading)<.96) return false;
  const h = patrol.heading, half = patrol.wid/2+.1;
  const muzzle = new Vector3(patrol.x+Math.cos(h)*half,patrol.y+1.12,patrol.z-Math.sin(h)*half);
  const tyre = tyreFoot({},car,3);
  tyre.y += .10;
  const {length,dir} = segment(muzzle,tyre);
  if (length<7 || length>38 || -dir.x*Math.sin(h)-dir.z*Math.cos(h)<.96) return false;
  const dx = player.pos.x-muzzle.x, dz = player.pos.z-muzzle.z;
  const along = dx*dir.x+dz*dir.z;
  if (along>=-3 && along<=length+3 && Math.abs(dx*dir.z-dz*dir.x)<3) return false;
  const cars = fire.cars().filter(c=>c!==patrol);
  if (police.P.car && !cars.includes(police.P.car)) cars.push(police.P.car);
  const hit = trace(world,muzzle,dir,length+.2,cars,peds ? [peds] : []);
  if (hit?.object!==car || hit.part!=='tyre' || hit.index!==3 || !breakCarPart(hit).destroyed) return false;
  hit.point = new Vector3().copy(hit.point);
  fire.audio.report(muzzle,false);
  fire.fx?.fire(muzzle,dir,hit.distance,hit);
  fire.onReport?.(muzzle.x,muzzle.y,muzzle.z,hit.point.x,hit.point.y,hit.point.z);
  return true;
}
