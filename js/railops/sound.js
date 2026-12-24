// The three sustained layers and departure are edited Sound recordings.
// Door leaves, brake release and rail joints are the game's prologue foley.
// Nothing here opens another context or goes around the game volume control.
import { audioGraph, cachedSound, warmSounds, railAmbience, panAt } from '../audio.js';

const bank=['rail_wheel','rail_traction','rail_cabin','rail_pull','story/junction',
  'story/open','story/door','story/brake','story/passenger','story/coach-pass'];
// Wheel level, motor pitch, acoustic transmission, joint level, door rate.
// These are listening adjustments, not manufacturer data.
const types={
  comfortjet: [.86,1.08,.54,.42,1.02],
  railjet: [.96,.94,.66,.55,.95],
  pendolino: [.83,1.26,.62,.48,1.12],
  rychlik: [1.13,.77,1,.95,.84],
  regiojet: [1.04,1.03,.82,.71,.99],
  local: [1,.9,.86,.75,1],
};
const clamp=(x,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
const range=430;
const loss=(d,r=18)=>Math.pow(r/(r+d),.88)*clamp((range-d)/75);
const target=(p,v,t,tau=.065)=>p.setTargetAtTime(v,t,tau);

export function motion(t,x,z,inside) {
  let nearest=Infinity, engine=Infinity, closest, power, px, pz;
  for(const v of t.cars) {
    const f=v.frame;
    const u=(x-f.x)*f.c+(z-f.z)*f.s;
    const lateral=(z-f.z)*f.c-(x-f.x)*f.s;
    const delta=u-v.dim.mid;
    const d=Math.hypot(lateral, Math.max(0, Math.abs(delta)-v.len/2));
    if(d<nearest) {
      nearest=d;
      closest=v;
      const along=clamp(u,v.dim.back,v.dim.front);
      px=f.x+along*f.c;
      pz=f.z+along*f.s;
    }
    const powered = v.spec?.role==='loco' || (t.family==='pendolino'
      ? ['681','683','684','682'].includes(v.spec.type) : !t.family && v===t.cars[0]);
    if(powered) {
      const dm=Math.hypot(delta,lateral);
      if(dm<engine){engine=dm;power=v;}
    }
  }
  const f=(power??closest).frame;
  const dx=x-(f.x+f.c*(power??closest).dim.mid),dz=z-(f.z+f.s*(power??closest).dim.mid);
  const towards=(dx*f.c+dz*f.s)*(t.flip?-1:1)/Math.max(4,Math.hypot(dx,dz));
  const doppler=inside?1:343/(343-clamp(t.speed,0,60)*towards);
  return {nearest,engine,doppler,x:px,z:pz,power:power??closest};
}

// One voice owns each sustained layer. A moving source has a fixed playback
// buffer. Its gain, pitch and position can change without restarting the loop.
function layer(ctx,bus,buffer,now,offset) {
  const src=ctx.createBufferSource(), gain=ctx.createGain(), lp=ctx.createBiquadFilter();
  const pan=ctx.createStereoPanner();
  src.buffer=buffer;
  src.loop=true;
  lp.Q.value=-3;
  gain.gain.value=0;
  src.connect(lp).connect(gain).connect(pan).connect(bus);
  src.start(now,offset%buffer.duration);
  src.onended=()=>{src.disconnect();lp.disconnect();gain.disconnect();pan.disconnect();};
  return {
    set(time,vol,rate,hz,bearing) {
      target(src.playbackRate,rate,time,.095);
      target(lp.frequency,hz,time);
      target(pan.pan,bearing,time,.04);
      // A paused game stops sending frames. Let the sound die away with it.
      gain.gain.cancelScheduledValues(time);
      target(gain.gain,vol,time,.09);
      target(gain.gain,0,time+.32,.1);
    },
    stop(time) {
      gain.gain.cancelScheduledValues(time);
      target(gain.gain,0,time,.04);
      src.stop(time+.24);
    },
  };
}

function voice(graph,t,read,time) {
  const {ctx,exterior}=graph;
  const [roll,pitch,leak,joint,door]=types[t.family]??types.local;
  const wheel=layer(ctx,exterior,read('rail_wheel'),time,t.id*1.77);
  const motor=layer(ctx,exterior,read('rail_traction'),time,t.id*2.35);
  let cabin=null,lastClosed=t.closed,lastSpeed=t.speed,braked=false,passed=false;
  let previous=null,walking=0,travelled=0,hits=0,foot=0;
  const cues=new Set();
  function play(name,now,gain,rate,pan,offset=0,duration) {
    const buf=read(name.startsWith('rail_') ? name : 'story/'+name);
    if(!buf||gain<.004)return;
    const src=ctx.createBufferSource(), g=ctx.createGain(), p=ctx.createStereoPanner();
    src.buffer=buf;
    src.playbackRate.value=rate;
    const len=Math.min(duration??buf.duration,buf.duration-offset);
    const end=now+len/rate;
    g.gain.setValueAtTime(0,now);
    g.gain.linearRampToValueAtTime(gain,now+.009);
    g.gain.setValueAtTime(gain,end-.04);
    g.gain.linearRampToValueAtTime(0,end);
    p.pan.value=pan;
    src.connect(g).connect(p).connect(exterior);
    cues.add(src);
    src.onended=()=>{src.disconnect();g.disconnect();p.disconnect();cues.delete(src);};
    src.start(now,offset,len);
  }
  return {
    update(now,dt,m,at,sealed,pan) {
      const {nearest:d,engine,doppler,power}=m;
      const v=t.speed, s=clamp(v/40), running=clamp(v/3);
      const accelerating=clamp(t.acceleration/.5), outside=sealed ? .21:1;
      const side=at?0:pan(m.x,m.z)*.76;
      const head=at?0:pan(power.frame.x,power.frame.z)*.91;
      const near=at?1:loss(d)*outside;
      const end=at?clamp((Math.abs(at.u)-5)/6):0;
      const open=at?end*(1-t.closed):0;
      const shell=at ? .12*leak+.16*end+.48*open:outside;
      const engineGain=loss(engine,32)*(at ? .35*leak+.16*end+.33*open : outside);
      const speedRate=.57+.78*s;
      wheel.set(now,roll*(.09+.72*Math.sqrt(s))*running*shell*loss(d),speedRate*(1+(doppler-1)*.52),
        at?1100+end*1450+open*3900:sealed?1200:900+14200/(1+d/68),side);
      motor.set(now,(.115+.28*s+.52*accelerating)*engineGain,pitch*(.59+.87*s)*doppler,
        at?1500+end*1100:sealed?1100:980+7500/(1+engine/95),head);
      if(at && !cabin) cabin=layer(ctx,exterior,read('rail_cabin'),now,t.id*1.41);
      if(cabin) {
        cabin.set(now,at ? .13+leak*.52*Math.sqrt(s)+.095*end:0,.74+.47*s,850+1600*leak+1300*end,0);
        if(!at){cabin.stop(now);cabin=null;}
      }
      if(v>7)braked=false;
      if(!braked&&lastSpeed>2.65&&v<=2.65&&t.acceleration<-.1) {
        braked=true;
        play('brake',now,near*(at ? .36 : .63),.97+.1*(pitch-1),side);
      }
      if(lastClosed===1&&t.closed<1)play('open',now,near*(at ? .46+.56*end:1),door,side);
      if(lastClosed===0&&t.closed>0)play('door',now,near*(at ? 1.02+.72*end : 1.78),1.38*door,side);
      if(lastSpeed===0&&v>0&&v<.6)play('rail_pull',now,1.08*engineGain,pitch,head);
      if(sealed && !passed && d<21 && v>14) {
        play('coach-pass',now,.78,1,side);
        passed=true;
      }
      if(d>90)passed=false;
      // Joint intervals in metres, not metronome time. More pronounced
      // in vestibules and over the bogies than in the middle of the saloon.
      travelled+=v*dt;
      if (travelled>=[39,44,32,55,47][hits%5]) {
        travelled=0;
        hits++;
        play('junction',now,near*joint*(at ? .39+.73*end : .81)*running,clamp(.65+s,.72,1.52),side,.68,1.45);
      }
      if(at && previous?.i===at.i && at!==previous) {
        walking+=Math.min(.4,Math.hypot(at.u-previous.u,at.v-previous.v));
        if(walking>.8){
          walking-=.8;
          foot^=1;
          play('passenger',now,foot ? .095:.12,(foot?1.01:.92)+end*.13,foot ? .13:-.13,1.1,.53);
        }
      }
      if(!at)walking=0;
      previous=at;
      lastClosed=t.closed;
      lastSpeed=v;
    },
    stop(now){
      wheel.stop(now);motor.stop(now);cabin?.stop(now);
      for(const src of cues)src.stop(now+.03);
    },
  };
}

export function createRailAudio({graph=audioGraph,read=cachedSound,warm=warmSounds,pan=panAt,duck=railAmbience}={}) {
  const playing=new Map();
  let ready=false;
  function remove(t) {
    const active=playing.get(t);
    if(!active)return;
    active.stop(active.ctx.currentTime);
    playing.delete(t);
  }
  return {
    remove,
    leave(){duck(0);},
    update(tr,dt){
      const g=graph();
      if (!g || tr.locked) {
        for(const t of playing.keys())remove(t);
        duck(0);
        return;
      }
      const {ctx}=g;
      const x=tr._fx,z=tr._fz;
      for(const t of tr.trains){
        if(t.hold || Math.hypot(t.x-x,t.z-z)>range+t.length){remove(t);continue;}
        const at=t===tr.riding ? tr._at : null;
        const m=motion(t,x,z,at);
        if(m.nearest>=range){remove(t);continue;}
        if(!ready){warm(bank);ready=true;}
        if(!read('rail_wheel') || !read('rail_traction') || !read('rail_cabin'))continue;
        let active=playing.get(t);
        if(!active) {
          active=voice(g,t,read,ctx.currentTime);
          active.ctx=ctx;
          playing.set(t,active);
        }
        active.update(ctx.currentTime,dt,m,at,!!tr.riding&&!at,pan);
      }
      duck(tr.riding ? .6+.35*tr.riding.closed : 0);
    },
  };
}
