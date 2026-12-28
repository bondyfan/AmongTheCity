import { audioGraph, cachedSound, warmSounds } from './audio.js';
import { smooth } from './ground-contact.js';
import { seam } from './soundscapes/voices.js';

const sounds=['crop-leaves','crop-stems'];
// Local fractions of the half-width and half-length. The leading panel
// meets fresh stems. Both flanks continue to brush them after it passes.
const probes=[
  [-1,-1,1],[-.5,-1,1],[0,-1,1],[.5,-1,1],[1,-1,1],
  [-1,-.55,.55],[1,-.55,.55],[-1,0,.55],[1,0,.55],
  [-1,.55,.55],[1,.55,.55],[-1,1,.35],[1,1,.35],
];
const totalWeight=probes.reduce((sum,p)=>sum+p[2],0);

export function cropMix(out,car,atlas,terrain,ear) {
  const m=car?.mesh?.userData?.body?.matrixWorld?.elements;
  const speed=car?.vGround ?? Math.abs(car?.speed);
  // Header z is the row mesh range, also present on Low. A fine mask
  // alone may still be resident under snow or with vegetation disabled.
  if(!m || car.air || !(speed>.18) || !atlas?.header[2] || !terrain?.ready(car.x,car.z))return false;
  let energy=0,stems=0,pan=0;
  const half=car.wid*.5, length=car.len*(car.speed<0?-.5:.5);
  for(const [across,along,weight] of probes){
    const u=half*across,v=length*along;
    const x=m[12]+u*m[0]+v*m[8], z=m[14]+u*m[2]+v*m[10];
    const id=atlas.read(x,z)&255;
    if(!id)continue;
    const at=id*16,s=atlas.table;
    if(!s[at] || s[at+3])continue;
    const h=s[at]*(1-.9*atlas.tracks.at(x,z));
    const clearance=m[13]+u*m[1]+v*m[9]-terrain.heightAt(x,z);
    if(clearance< -1 || h<.14+clearance)continue;
    const contact=weight*s[at+15]*smooth(.14,.55,h-Math.max(0,clearance))*
      (.26+.74*smooth(.28,2.1,h));
    energy+=contact;
    stems+=contact*(.23+.6*smooth(.75,2,h))*(1-.38*s[at+2]);
    pan+=contact*across;
  }
  if(energy<.001)return false;
  const fast=Math.min(1,speed/24);
  const gain=(.13+.21*Math.sqrt(fast))*Math.sqrt(energy/totalWeight)*smooth(.18,1.8,speed);
  const body=stems/energy;
  out.leaves=gain*Math.sqrt(1-body);
  out.stems=gain*Math.sqrt(body);
  out.rate=.68+.56*Math.sqrt(fast);
  out.pan=.72*pan/energy*(m[0]*ear[0]+m[2]*ear[2]);
  out.cutoff=car.mesh.userData.cabin ? 5100 : 16000;
  return true;
}

function layer(ctx,dry,buffer) {
  const source=ctx.createBufferSource(), gain=ctx.createGain(), stereo=ctx.createStereoPanner();
  source.buffer=buffer;
  source.loop=true;
  Object.assign(source,seam(buffer));
  gain.gain.value=0;
  // Like raindrops on glass, contact travels through the panels. The
  // outside-world lowpass removes most of the scrape, so roll it off
  // separately and use the same volume-controlled bus as roof impacts.
  const panel=ctx.createBiquadFilter();
  panel.type='lowpass';
  panel.Q.value=-3;
  source.connect(gain).connect(panel).connect(stereo).connect(dry);
  source.onended=()=>{source.disconnect();gain.disconnect();panel.disconnect();stereo.disconnect();};
  source.start(ctx.currentTime,source.loopStart+Math.random()*(source.loopEnd-source.loopStart));
  return {source,volume:gain.gain,pan:stereo.pan,frequency:panel.frequency,level:0,rate:0,side:2};
}

export class CropRustle {
  mix={};
  update(car,atlas,terrain,camera) {
    if(!car || !atlas){this.stop();return;}
    if(!this.warmed && atlas.header[2]){
      warmSounds(sounds,true);
      this.warmed=true;
    }
    if(!cropMix(this.mix,car,atlas,terrain,camera.matrixWorld.elements)){
      if(this.layers)this.fade();
      return;
    }
    const graph=audioGraph();
    if(!graph){this.stop();return;}
    this.play(graph,this.mix);
  }

  play({ctx,dry},mix,buffers) {
    if(!this.layers){
      buffers??=sounds.map(cachedSound);
      if(!buffers.every(Boolean))return;
      this.ctx=ctx;
      this.layers=buffers.map(buffer=>layer(ctx,dry,buffer));
    }
    this.quietAt=null;
    const now=ctx.currentTime;
    for(let i=0;i<2;i++){
      const b=this.layers[i], level=i?mix.stems:mix.leaves;
      if(Math.abs(level-b.level)>=.001){
        b.volume.setTargetAtTime(level,now,.038);
        b.level=level;
      }
      if(Math.abs(mix.rate-b.rate)>=.005){
        b.source.playbackRate.setTargetAtTime(mix.rate*(i?.94:1.04),now,.075);
        b.rate=mix.rate;
      }
      if(Math.abs(mix.pan-b.side)>=.015){
        b.pan.setTargetAtTime(mix.pan+(i?.09:-.09),now,.06);
        b.side=mix.pan;
      }
      if(b.cutoff!==mix.cutoff){
        if(!b.cutoff)b.frequency.value=mix.cutoff;
        else b.frequency.setTargetAtTime(mix.cutoff,now,.07);
        b.cutoff=mix.cutoff;
      }
    }
  }

  fade() {
    const now=this.ctx.currentTime;
    if(this.quietAt==null){
      this.quietAt=now+.37;
      for(const b of this.layers){
        b.volume.setTargetAtTime(0,now,.062);
        b.level=0;
      }
    }else if(now>=this.quietAt)this.stop();
  }

  stop() {
    if(!this.layers)return;
    const now=this.ctx.currentTime;
    for(const b of this.layers){
      b.volume.setTargetAtTime(0,now,.018);
      b.source.stop(now+.12);
    }
    this.layers=null;
  }
}

export const cropRustle=new CropRustle();
