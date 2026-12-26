import { panFor, behindness } from '../spatialsfx.js';

// The private scapes/ recordings have no encoded loop points. Skip the
// decoder edges and overlap the tail with the head once, before first play.
// At the wrap the next sample is the unmodified continuation of the head.
const seams = new WeakMap();
export function seam(buffer) {
  if (seams.has(buffer)) return seams.get(buffer);
  const rate = buffer.sampleRate;
  const start = Math.round(.24*rate), end = buffer.length-start;
  const n = Math.min(Math.round(rate*1.85),Math.floor((end-start)/3));
  for (let c=0;c<buffer.numberOfChannels;c++) {
    const data = buffer.getChannelData(c);
    for (let i=0;i<n;i++) {
      const t = i/(n-1), j = end-n+i;
      data[j] = Math.sqrt(1-t)*data[j]+Math.sqrt(t)*data[start+i];
    }
  }
  const points = { loopStart:(start+n)/rate, loopEnd:end/rate };
  seams.set(buffer,points);
  return points;
}

export function aim(ear,point,width) {
  if (!point) return {pan:0,back:0};
  const x = point.x-ear.x, z = point.z-ear.z;
  return {pan:width*panFor(x,z,ear.fx,ear.fz),back:behindness(x,z,ear.fx,ear.fz)};
}

// A cap includes sources playing out their fades. Loading only ever warms
// the shared cache. The current frame decides whether to start a voice.
export class Voices {
  constructor(graph,limit,lookup) {
    this.graph = graph;
    this.limit = limit;
    this.lookup = lookup;
    this.live = new Set();
    this.nextChange = 0;
  }

  start(spec,loop,t) {
    if (this.live.size>=this.limit) return;
    const buffer = this.lookup(spec.name);
    if (!buffer) return;
    const {ctx,master,exterior} = this.graph;
    const source = ctx.createBufferSource(), gain = ctx.createGain();
    const filter = ctx.createBiquadFilter(), pan = ctx.createStereoPanner();
    filter.type = 'lowpass';
    filter.Q.value = -3;
    gain.gain.value = 0;
    source.buffer = buffer;
    source.loop = loop;
    if (loop) Object.assign(source,seam(buffer));
    const v = { source,filter,pan,gain,loop,spec,speed:.96+Math.random()*.08 };
    // Schedule both edges of an excerpt on the audio thread. A frame
    // hitch or a pan/duck update must never cut through an audible sample.
    if (spec.span) {
      const envelope = v.envelope = ctx.createGain();
      const duration = spec.span/(spec.rate*v.speed);
      const fade = Math.min(spec.fade,duration*.45);
      envelope.gain.setValueAtTime(0,t);
      envelope.gain.linearRampToValueAtTime(1,t+fade);
      envelope.gain.setValueAtTime(1,t+duration-fade);
      envelope.gain.linearRampToValueAtTime(0,t+duration);
      source.connect(envelope);
    }
    (v.envelope ?? source).connect(filter).connect(pan).connect(gain).connect(spec.local?master:exterior);
    // Break up recognisable rises in the chatter before they come round
    // again. Keep the two perspectives out of step, even standing still.
    if (loop && spec.local) v.change = t+(spec.id==='group' ? 4 : 6)+Math.random()*2.7;
    source.onended = () => {
      this.live.delete(v);
      v.envelope?.disconnect();
      source.disconnect(); filter.disconnect(); pan.disconnect(); gain.disconnect();
    };
    this.live.add(v);
    if (spec.span) source.start(t,spec.offset,spec.span);
    else source.start(t,loop ? source.loopStart+Math.random()*(source.loopEnd-source.loopStart) : 0);
    return v;
  }

  release(v,t,fast,overlap=false) {
    if (v.ending && (!fast || v.fast)) return;
    v.ending = true;
    v.fast = fast;
    const tau = fast ? .035 : overlap ? .58 : .22;
    v.gain.gain.setTargetAtTime(0,t,tau);
    v.source.stop(t+tau*7);
  }

  stop() {
    for (const v of this.live) this.release(v,this.graph.ctx.currentTime,true);
  }

  mix(ear,beds,event,duck) {
    const t = this.graph.ctx.currentTime;
    for (const v of this.live) {
      if (v.ending || !v.loop) continue;
      const i = beds.findIndex(s=>s.id===v.spec.id && s.name===v.spec.name);
      if (i<0) this.release(v,t,false);
      else if (t>=v.change && t>=this.nextChange && this.live.size<this.limit-1) {
        this.release(v,t,false,true);
        this.nextChange = t+1.6;
      } else v.spec = beds.splice(i,1)[0];
    }
    for (const spec of beds) this.start(spec,true,t);
    if (event) this.start(event,false,t);
    for (const v of this.live) {
      if (v.ending) continue;
      const s = v.spec, p = s.point;
      let volume = s.gain*duck, cutoff = s.hz;
      if (!v.loop) {
        const d = Math.hypot(p.x-ear.x,p.z-ear.z);
        const active = s.local ? ear.social : ear[s.gate ?? 'songs'];
        if (d>=s.range || !active) {
          this.release(v,t,true);
          continue;
        }
        volume *= (1-d/s.range)*Math.min(1,(s.ref??9)/Math.max(1,d));
        if (s.air) cutoff = Math.max(3600,cutoff-d*s.air);
      }
      const {pan,back} = aim(ear,p,s.width??.8);
      const hz = cutoff*(1-.39*back);
      const rate = (s.rate??1)*v.speed;
      if (!v.ready) {
        v.pan.pan.value = pan;
        v.filter.frequency.value = hz;
        v.source.playbackRate.value = rate;
      } else {
        if (pan!==v.p) v.pan.pan.setTargetAtTime(pan,t,.055);
        if (hz!==v.hz) v.filter.frequency.setTargetAtTime(hz,t,.12);
        if (rate!==v.rate) v.source.playbackRate.setTargetAtTime(rate,t,.28);
      }
      if (volume!==v.volume) {
        const tau = !v.loop && !v.ready ? .004 : volume<v.volume ? .09 : v.loop ? .36 : .1;
        v.gain.gain.setTargetAtTime(volume,t,tau);
      }
      v.ready = true;
      v.volume = volume; v.p = pan; v.hz = hz; v.rate = rate;
    }
  }
}
