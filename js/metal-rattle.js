import { audioGraph, spatialBufferCue } from './audio.js';
import { rng } from './seeded.js';

// Excite short steel resonators with a scrape and irregular impacts.
// Cache the four variants, then play each hit through one spatial voice.
export function rattleSamples(rate,wire,broken) {
  const rand=rng(wire ? 515 : 761);
  const out=new Float32Array(Math.ceil(rate*(broken ? .81 : .43)));
  const taps=broken ? [0,.013,.046,.069,.083,.15,.167,.20,.286,.30,.39,.45,.473,.55] :
    [0,.022,.064,.08,.14,.181,.235];
  for (const t of taps) {
    let power=t ? (.42+.48*rand())*(1-t/taps.at(-1)*.84) : 1;
    if (broken && t===.167) power=.83;
    const decay=Math.exp(-(t ? 80+120*rand() : 46)/rate);
    for (let j=Math.round(t*rate); j<out.length && power>.001; j++) {
      out[j]+=(rand()-.5)*power;
      power*=decay;
    }
  }
  const delays=(wire ? [2.67,1.53,.81,.62] : [5.13,3.69,1.29,.89])
    .map(ms=>new Float32Array(Math.round(ms*rate/1000)));
  let low=0,body=0,base=0;
  for (let i=0;i<out.length;i++) {
    const tap=out[i];
    low+=.35*(tap-low);
    body+=.04*(low-body);
    base+=.014*(body-base);
    let metal=0;
    for(let k=0;k<delays.length;k++) {
      const line=delays[k], at=i%line.length, value=line[at];
      line[at]=low-body+(.97*value+.03*line[(at+1)%line.length])*(.91-k*.035);
      metal+=value;
    }
    out[i]=Math.tanh(metal*.55+low*.68+body*(wire ? 1 : 2)+base*(broken ? 4 : 1));
  }
  return out;
}

const cache=new Map();
export function metalRattle(x,y,z,closing,wire,broken) {
  const graph=audioGraph();
  if (!graph) return;
  const {ctx}=graph, key=wire*2+Number(broken);
  let clip=cache.get(key);
  if (!clip || clip.sampleRate!==ctx.sampleRate) {
    const samples=rattleSamples(ctx.sampleRate,wire,broken);
    clip=ctx.createBuffer(1,samples.length,ctx.sampleRate);
    clip.copyToChannel(samples,0);
    cache.set(key,clip);
  }
  const strength=Math.min(1,closing/15);
  spatialBufferCue(clip,.16+.52*strength+(broken ? .2 : 0),.91+.14*Math.random()+.07*strength,x,z,9,80,y);
}
