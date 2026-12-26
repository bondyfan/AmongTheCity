import { SOUND_MS, panFor } from './spatialsfx.js';
import { HALL, inLobby } from './anti-strike/hall-site.js';

const axes=[{x:1,y:0,z:0},{x:-1,y:0,z:0},{x:0,y:0,z:1},{x:0,y:0,z:-1}];
const up={x:0,y:1,z:0};
const reach=49;

// Probe at the source, including for a shot we hear over the network. The
// active geometry knows about holes and doorways. Distant facades that have
// no active interior still reflect the shot back across the street.
export function cityAcoustics(world,o,inside) {
  const {x,y,z}=o, rooms=world?.interiors;
  const lobby=world?.antiStrike && inLobby(o,y-1.4);
  const m=rooms?.modelAt?.(x,z);
  const covered=!!(inside || (m && (!m.plan || (y>=m.plan.y0 && y<m.plan.top))) ||
    world?.stores?.covered?.(x,z) || world?.airport?.covered?.(x,z) ||
    world?.stationPassages?.inside?.(x,z,y) || lobby);
  const cast=(origin,d,max)=>{
    const hit=rooms?.traceImpact?.(origin,d,max);
    const stop=hit?.distance ?? max;
    if (lobby && d.y>0) return Math.min(stop,HALL.y+7.55-y);
    if (world) for(let t=lobby ? .1 : .65;t<stop;t+=lobby ? .22 : 1.8) {
      const px=x+d.x*t, py=y+d.y*t, pz=z+d.z*t;
      if(world.antiStrike?.solid(px,py,pz) || world.buildingHitAt?.(px,py,pz)) return t;
    }
    return stop;
  };
  return spaceAt(o,cast,covered);
}

export function spaceAt(o,cast,covered=false,hall=false) {
  const walls=[];
  let width=0;
  for (const dir of axes) {
    const d=Math.min(reach,Math.max(.5,cast?.(o,dir,reach) ?? reach));
    if (d<reach) walls.push({dir,d});
    width+=Math.min(18,d)/2;
  }
  const ceiling=hall ? 48 : (cast?.(o,up,reach) ?? reach);
  const enclosed=covered || ceiling<reach;
  const size=hall || (enclosed && width>16 && ceiling>5) ? 'hall' :
    enclosed ? 'room' : walls.length ? 'street' : 'field';
  if(enclosed) walls.push({dir:up,d:ceiling<reach ? ceiling : 2.4});
  walls.sort((a,b)=>a.d-b.d);
  const wet={room:.49,hall:.68,street:.12+.043*walls.length,field:.047}[size];
  // Retain a late return as well as a close one in an asymmetric street.
  const taps=walls.length>3 ? [walls[0],walls[1],walls.at(-1)] : walls;
  return {size,wet,taps};
}

// Image sources let the two ears hear the bounce coming from the wall.
// Delay is the *extra* path over the direct voice, already time of flight
// corrected. Keep a minimum delay for a listener across a thin partition.
export function reflections(profile,dx,dz,fx,fz) {
  const direct=Math.hypot(dx,dz);
  return profile.taps.map(({dir,d})=>{
    const x=dx+2*d*dir.x,z=dz+2*d*dir.z;
    const distance=Math.hypot(x,z,2*d*dir.y);
    return {pan:panFor(x,z,fx,fz),delay:Math.max(.005,(distance-direct)/SOUND_MS),
      gain:(profile.size==='street' ? .19 : .25)/(1+d*.058)};
  });
}

// One stereo room impulse per acoustic class and output bus. The player's
// protected mix must not capture remote returns, or vice versa. Short physical
// echoes are kept out of this diffuse tail.
const buses=new WeakMap();
export const decaySeconds={field:.46,street:1.19,room:.81,hall:2.85};
function bus(ctx,out,size) {
  if(!buses.has(out)) buses.set(out,new Map());
  const bank=buses.get(out);
  if(bank.has(size)) return bank.get(size);
  const seconds=decaySeconds[size], rate=ctx.sampleRate;
  const impulse=ctx.createBuffer(2,Math.ceil(rate*seconds),rate);
  const lead=Math.round(rate*(size==='hall' ? .066 : size==='room' ? .016 : .039));
  for (let c=0;c<2;c++) {
    const data=impulse.getChannelData(c);
    let sum=0;
    for(let i=lead;i<data.length;i++) {
      const t=(i-lead)/(data.length-lead);
      data[i]=(2*Math.random()-1)*Math.exp(-6.9*t)*Math.min(1,t*120);
      sum+=data[i]**2;
    }
    const scale=.86/Math.sqrt(sum);
    for(let i=lead;i<data.length;i++) data[i]*=scale;
  }
  const verb=ctx.createConvolver();
  verb.normalize=false;
  verb.buffer=impulse;
  verb.connect(out);
  bank.set(size,verb);
  return verb;
}

export function scatter(ctx,out,env,profile,level,cutoff,dx,dz,fx,fz) {
  const low=ctx.createBiquadFilter(), send=ctx.createGain();
  low.type='lowpass'; low.frequency.value=Math.min(cutoff,profile.size==='room'?5700:3850);
  low.Q.value=.5;
  env.connect(low);
  send.gain.value=profile.wet*level;
  low.connect(send).connect(bus(ctx,out,profile.size));
  for(const tap of reflections(profile,dx,dz,fx,fz)) {
    const gain=ctx.createGain(), delay=ctx.createDelay(.4);
    gain.gain.value=tap.gain*level;
    delay.delayTime.value=tap.delay;
    low.connect(gain).connect(delay);
    if(ctx.createStereoPanner){
      const pan=ctx.createStereoPanner();
      pan.pan.value=tap.pan;
      delay.connect(pan).connect(out);
    } else delay.connect(out);
  }
  // env is disconnected by the voice on ended. Downstream delay tails can
  // finish naturally, and no per-shot input stays on a shared bus.
}
