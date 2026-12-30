import { audioGraph, cachedSound, spatialBufferCue, warmSounds } from './audio.js';
import { SURF } from './surfaces.js';

const BANK = 'car_landing.wav';
let warmed = false, coldThud, layers;

export function warmLanding() {
  if (warmed) return;
  warmed = true;
  warmSounds([BANK], true);
}

// Edited mono Sound recordings. Each layer starts on the contact clock:
// tyre flex, loose material, damper travel and a delayed steel bump stop.
// Cut once at the decoded rate, which may differ from the file's 48 kHz.
export function landingLayers(ctx, bank) {
  const sr = bank.sampleRate;
  const samples = bank.getChannelData(0);
  function cut(start, end) {
    const data = samples.subarray(Math.round(start*sr), Math.round(end*sr));
    const buffer = ctx.createBuffer(1, data.length, sr);
    buffer.getChannelData(0).set(data);
    return buffer;
  }
  return {
    tyre: cut(0, .58),
    dirt: cut(.58, 1.26),
    spring: cut(1.26, 2.06),
    stop: cut(2.06, 2.97),
  };
}

// Use the tyres that actually landed. The filtered offroad drag can still
// describe the takeoff surface on the first frame back on the ground.
export function landingMix(car, strength, weather, mass) {
  let count = 0, loose = 0, soft = 0;
  for (const w of car._ride?.wheels ?? []) {
    if (!w.grounded) continue;
    count++;
    if (!w.loose) continue;
    loose += w.id === SURF.gravel || w.id === SURF.dirt || w.id === SURF.ballast ? 1 : .55;
    soft += Math.max(w.grass, w.mud);
  }
  const cushion = Math.min(1, soft / (count || 1) + weather.snow);
  const dirt = loose / (count || 1) * (1 - weather.snow);
  const weight = Math.min(1, Math.max(0, (mass - 1) / 3));
  const level = (.09 + .76 * strength) * (1 - .18 * cushion);
  return {
    rate: 1.13 - .17 * strength - .15 * weight - .08 * cushion,
    tyre: level * (.74 - .26 * dirt),
    dirt: level * .44 * dirt,
    spring: level * (.58 + .27 * strength),
    stop: Math.max(0, strength - .5) * .76 * (1 - .18 * cushion),
  };
}

// A short jump can beat the network. Give the tyre a low pulse and
// the linkage a short metallic response without queuing a delayed hit.
function knock(ctx) {
  if (coldThud) return coldThud;
  coldThud = ctx.createBuffer(1, 9600, 24000);
  const data = coldThud.getChannelData(0);
  function mode(start, hz, decay, gain) {
    for (let i = start; i < data.length; i++) {
      const t = (i-start) / 24000;
      data[i] += gain * Math.sin(2*Math.PI*hz*t) * Math.exp(-decay*t);
    }
  }
  mode(0, 66, 27, .73);
  mode(960, 421, 39, .29);
  mode(960, 1123, 26, .18);
  mode(1740, 1786, 42, .14);
  mode(4200, 780, 38, .08);
  return coldThud;
}

export function playLanding(car, strength, weather, mass) {
  const graph = audioGraph();
  if (!graph) return;
  const mix = landingMix(car, strength, weather, mass);
  const play = (buffer, gain) => spatialBufferCue(buffer, gain, mix.rate,
    car.x, car.z, 8, 40 + strength * 55, car.y);
  const bank = cachedSound(BANK);
  if (!bank) {
    play(knock(graph.ctx), mix.tyre + mix.dirt);
    return;
  }
  layers ??= landingLayers(graph.ctx, bank);
  play(layers.tyre, mix.tyre);
  play(layers.spring, mix.spring);
  if (mix.dirt) play(layers.dirt, mix.dirt);
  if (mix.stop) play(layers.stop, mix.stop);
}
