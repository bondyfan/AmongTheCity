import { CarRadio, STATIONS } from '../carradio.js';
import { audioGraph, initAudio } from '../audio.js';
import { clamp } from './plan.js';
import { transmission } from './acoustics.js';
import { worldT } from '../worldclock.js';

const channel=STATIONS.findIndex(s=>s.name==='Evropa 2');
const station=STATIONS[channel];

// Short, decorrelated stereo room. Use an impulse generated in memory so
// the only request this system ever needs is the actual MP3 stream.
function room(ctx) {
  const n=Math.floor(.88*ctx.sampleRate);
  const ir=ctx.createBuffer(2,n,ctx.sampleRate);
  for(let i=0;i<2;i++) {
    const data=ir.getChannelData(i);
    for(let j=Math.floor(ctx.sampleRate*.026);j<n;j++)
      data[j]=(Math.random()*2-1)*Math.exp(-6.5*j/n);
    for(const t of [.014,.023,.039,.061]) data[Math.floor(ctx.sampleRate*(t+i*.002))]=5;
  }
  return ir;
}

// Also accepts a live feed from the parked car. It owns that source and
// keeps its own tuning, hands-free volume and cabin routing.
export function clubMix({ctx,dry}, media, tap=null) {
  const nodes=[];
  function own(n) { nodes.push(n); return n; }
  function gain(k=0) {
    const n=own(ctx.createGain());
    n.gain.value=k;
    return n;
  }
  function filter(type,f,db=0) {
    const n=own(ctx.createBiquadFilter());
    n.type=type;
    n.frequency.value=f;
    n.Q.value=-3;
    n.gain.value=db;
    return n;
  }
  const input=tap ?? own(media.output ?? ctx.createMediaElementSource(media));
  const high=filter('highpass',34);
  const low=filter('lowpass',85);
  const full=gain(), centre=gain(), wet=gain(), out=gain(), level=gain();
  const pan=own(ctx.createStereoPanner());
  const verb=own(ctx.createConvolver());
  verb.buffer=room(ctx);
  centre.channelCount=1;
  centre.channelCountMode='explicit';
  const meter=own(ctx.createAnalyser());
  meter.fftSize=1024;
  meter.smoothingTimeConstant=.48;
  const time=new Float32Array(meter.fftSize), freq=new Uint8Array(8);
  input.connect(high).connect(filter('lowshelf',105,2.4)).connect(low);
  high.connect(meter);
  low.connect(full).connect(pan);
  low.connect(centre).connect(pan);
  pan.connect(out);
  pan.connect(filter('highpass',155)).connect(filter('lowpass',6400)).connect(verb).connect(wet).connect(out);
  const compressor=own(ctx.createDynamicsCompressor());
  compressor.threshold.value=-10;
  compressor.knee.value=6;
  compressor.ratio.value=5;
  compressor.attack.value=.004;
  compressor.release.value=.165;
  out.connect(compressor).connect(level).connect(dry);
  let prev={}, power=0;
  function set(param,value,tc=.085) { param.setTargetAtTime(value,ctx.currentTime,tc); }
  return {
    input, output:level,
    hasSignal() {
      meter.getFloatTimeDomainData(time);
      return time.some(v=>Math.abs(v)>.001);
    },
    pulse(dt) {
      meter.getByteFrequencyData(freq);
      const bass=clamp(((freq[1]+freq[2]+freq[3])/3-115)/115);
      power+=(bass-power)*(1-Math.exp(-dt*(bass>power?14:4)));
      return power;
    },
    place(next) {
      if(next.hz!==prev.hz) set(low.frequency,Math.min(ctx.sampleRate*.47,next.hz));
      if(next.gain!==prev.gain) set(out.gain,next.gain);
      if(next.width!==prev.width) {
        set(full.gain,next.width);
        set(centre.gain,1-next.width);
      }
      if(next.space!==prev.space) set(wet.gain,next.space);
      if(next.pan!==prev.pan) set(pan.pan,next.pan);
      prev=next;
    },
    level(k) { set(level.gain,k*station.trim,k?.06:.014); },
    dispose() {
      if(tap) {
        // A retune may already have disconnected every output of this tap.
        try { input.disconnect(high); } catch {}
      }
      for(const node of nodes) node.disconnect();
    },
  };
}

export class ClubSound {
  constructor() {
    // Reuse the game's CORS, buffering, network backoff and gesture handling.
    const rx=this.rx=new CarRadio(()=>audioGraph(true),false,(g,m)=>clubMix(g,m));
    rx.index=channel;
    rx.volume=100;
    rx.offline=navigator.onLine===false;
    window.addEventListener('offline',()=>rx.network(true));
    window.addEventListener('online',()=>rx.network(false));
    window.addEventListener('pagehide',()=>this.stop(true));
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stop(true);});
    const unlock=()=>{
      if(rx.status!=='blocked' || !rx.car) return;
      initAudio();
      rx.connect();
    };
    window.addEventListener('pointerdown',unlock,true);
    window.addEventListener('keydown',unlock,true);
  }
  untap() {
    if(!this.tap) return;
    this.tap.club=false;
    this.shared.dispose();
    this.tap=this.shared=null;
  }
  stop(now=false) {
    this.endTrack();
    this.untap();
    if(this.rx.car || now) this.rx.stop(now);
    this.place=null;
  }
  endTrack() {
    if(!this.deck)return;
    const {source,mix}=this.deck;
    source.stop();
    mix.dispose();
    this.deck=null;
  }
  playTrack(site,y,next,dt) {
    const audio=audioGraph();
    if(!audio)return 0;
    const index=site.track(y);
    if(index!==this.deck?.index) {
      this.endTrack();
      this.untap();
      if(this.rx.car)this.rx.stop(true);
      const source=audio.ctx.createBufferSource();
      source.buffer=site.record(audio.ctx,index);
      source.loop=true;
      const mix=clubMix(audio,null,source);
      mix.level(.8);
      const time=worldT(),len=source.buffer.duration;
      source.start(0,(time%len+len)%len);
      this.deck={index,source,mix};
    }
    this.deck.mix.place(next);
    return this.deck.mix.pulse(dt);
  }
  update(site,player,dir,enabled,car,dt) {
    const rx=this.rx;
    if(!enabled || !site || document.hidden) { this.stop(); return 0; }
    const {p,base}=site, {x,z}=player.pos;
    const {u,v}=p.local(x,z);
    const inside=site.inside(x,z,player.y);
    const range=Math.hypot(u,v,player.y-base-p.drop);
    if(!inside && range>(this.place?39:34)) { this.stop(); return 0; }
    const next=site.transmission?.(u,v,player.y,inside)??transmission(p,u,v,inside);
    if(!inside) next.gain*=clamp(1-Math.abs(player.y-base-p.drop)/6);
    const src=p.at(next.sourceU??0,next.source);
    const dx=src.x-x,dz=src.z-z;
    next.pan=(dz*dir.x-dx*dir.z)/Math.max(2,Math.hypot(dx,dz))*(.64-.55*next.width);
    this.place=next;
    if(site.track)return this.playTrack(site,player.y,next,dt);
    this.endTrack();
    const feed=car.car && car.station===station && car.mix?.input && car.mix;
    if(this.tap && this.tap!==feed) this.untap();
    if(feed && !this.tap) {
      rx.stop(true);
      this.tap=feed;
      feed.club=true;
      this.shared=clubMix(audioGraph(true),null,feed.input);
      this.shared.level(1);
    }
    if(!feed && !rx.car) {
      rx.car=p;
      rx.failures=0;
      rx.connect();
    }
    const mix=this.shared ?? rx.mix;
    mix?.place(next);
    return mix?.pulse(dt) ?? 0;
  }
}
