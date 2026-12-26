import { cachedSound, warmSounds } from '../audio.js';
import { takePicker } from '../fight-bank.js';

// player-wounds.mp3, local mix of two CC0 1.0 Freesound sources.
// JustInvoke, Bullet Blood 1–4 https://freesound.org/people/JustInvoke/packs/8637/
// magnuswaker, Pound of Flesh 1 https://freesound.org/people/magnuswaker/sounds/522091/
// Each 350 ms take has a 50 ms guard. The wet tail peaks after the muzzle crack.
const WOUNDS = 'player-wounds';
const CUTS = [0,400,800,1200,1600];

export function createImpact(random, sample = cachedSound) {
  const pick = takePicker(random);
  warmSounds([WOUNDS],true);
  return ({ctx,dry},{damage,armor},cabin) => {
    const power = Math.min(1, (damage + armor*.72)/48);
    const plate = armor/(damage+armor);
    const reel = damage > 0 && sample(WOUNDS);
    const voice = ctx.createBufferSource();
    if (reel && reel.duration >= 1.55) {
      const rate = reel.sampleRate;
      const from = Math.round(CUTS[pick(CUTS)]*rate/1000);
      const buffer = ctx.createBuffer(1,Math.round(rate*.35),rate);
      const data = buffer.getChannelData(0), source = reel.getChannelData(0);
      const gain = (.72+.16*power)*(1-.37*plate);
      for (let i=0; i<data.length; i++) data[i] = source[from+i]*gain;
      voice.buffer = buffer;
      voice.playbackRate.value = (.975+random()*.09)*(1-.14*power)*(cabin ? .94 : 1);
    } else {
      // A plate hit stays dry. A cold cache never queues a late impact.
      voice.buffer = transient(ctx,power,plate,cabin,random);
    }
    voice.connect(dry); // Inside the cabin, still controlled by the game volume.
    return voice;
  };
}

function transient(ctx, power, plate, cabin, random) {
  const rate = ctx.sampleRate;
  const duration = .135+.055*power;
  const buffer = ctx.createBuffer(1, Math.ceil(rate*duration),rate);
  const data = buffer.getChannelData(0);
  const pitch = (.94 + random()*.12) * (1.1 - power*.24);
  const weight = .33 + power*.32;
  let low = 0, mid = 0;
  for (let i=0; i<data.length; i++) {
    const t = i/rate, phase = t*2*Math.PI*pitch;
    const noise = random()*2-1;
    low += (noise-low)*.055;
    mid += (noise-mid)*.38;
    const attack = Math.min(1,t*900,(data.length-1-i)*200/rate);
    const thud = Math.sin(phase*(78+92*Math.exp(-42*t))) * Math.exp(-32*t);
    const snap = (mid-low)*Math.exp(-95*t) + low*Math.exp(-33*t);
    const rustle = Math.max(0,1-Math.abs(t-.034)*56) * (mid-low);
    const ring = plate && plate*(Math.sin(phase*1280)+.57*Math.sin(phase*2247))*Math.exp(-58*t);
    const panel = cabin ? Math.sin(phase*285)*Math.exp(-39*t) : 0;
    data[i] = attack * weight * (.56*thud + .76*snap + .36*(1-plate)*rustle + .34*ring + .28*panel);
  }
  return buffer;
}
