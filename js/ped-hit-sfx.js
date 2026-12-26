import { audioGraph, cachedSound, gainAt, spatialBufferCue, warmSounds } from './audio.js';
import { SOUND_MS } from './spatialsfx.js';

// Original wordless Sound takes and layered cloth, weight and panel impacts.
// One mono MP3 per performer plus one for contact, ordered from light to hard.
// Boundaries in ms, including a final end marker. Voices have 180 ms of quiet
// at the front for reaction time, independent of the street's travel delay.
export const HIT_CUTS = {
  body: [0, 650, 1050, 1600, 2000, 2550, 3100, 3650, 4150, 4750, 5450, 6050, 6950],
  m1: [0, 850, 1500, 2100, 2700, 3750, 4700, 5750, 7150, 8700],
  m2: [0, 1000, 1850, 2450, 3150, 4150, 5200, 6750, 8250, 9650],
  f1: [0, 700, 1400, 2100, 2750, 3550, 4950, 6300, 8000, 10000],
  f2: [0, 650, 1300, 2150, 3000, 4150, 5550, 6850, 8050, 9350],
};
const nameOf = key => 'ped-hit/' + key;
const unit = x => Math.max(0, Math.min(1, x));

function cut(ctx, bank, key, index, skipMs) {
  const marks = HIT_CUTS[key], sr = bank.sampleRate;
  const start = Math.round((marks[index] + skipMs) * sr / 1000);
  const end = Math.min(bank.length, Math.round(marks[index + 1] * sr / 1000));
  if (end <= start) return null;
  const clip = ctx.createBuffer(1, end - start, sr);
  clip.getChannelData(0).set(bank.getChannelData(0).subarray(start, end));
  return clip;
}

// The first hit can beat the network on a slow connection. Keep its onset
// synchronous and quiet. No queued screams or backlog when a download ends.
function knock(ctx, random) {
  const sr = ctx.sampleRate, clip = ctx.createBuffer(1, Math.round(sr * .14), sr);
  const data = clip.getChannelData(0), frequency = 79 + 30 * random();
  for (let i = 0; i < data.length; i++) {
    const t = i / sr;
    const pulse = Math.sin(2 * Math.PI * frequency * (t + .009 * (1 - Math.exp(-t * 95))));
    data[i] = (1 - Math.exp(-t * 750)) * (.44 * pulse * Math.exp(-t * 46)
      + .16 * (2 * random() - 1) * Math.exp(-t * 175));
  }
  return clip;
}

// Share history between people in the same cast, even across strength bands.
// Rejected sounds (too far away or no free spatial voice) spend no cooldown.
function choose(history, key, first, last, now, random) {
  const pool = [];
  const gap = key === 'body' ? 1 : 2.5;
  for (let i = first; i <= last; i++) {
    if (history.some((h, j) => h.index === i && (j >= history.length - 2 || now - h.time < gap))) continue;
    pool.push(i);
  }
  return pool[Math.floor(random() * pool.length)];
}

export function createPedHitSfx(voiceFor, random = Math.random) {
  const keys = Object.keys(HIT_CUTS);
  warmSounds(keys.map(nameOf), true);
  const history = new Map(keys.map(key => [key, []]));
  const people = new WeakMap();
  const active = [];
  let nextBody = 0, nextVoice = 0;

  function layer(ctx, p, key, first, gain, rate, range, skipMs) {
    const now = ctx.currentTime;
    const body = key === 'body';
    const recent = history.get(key);
    if (!recent || gainAt(gain, p.x, p.z, range) < .012) return 0;
    const index = choose(recent, key, first, first + (first === 0 ? 3 : 4), now, random);
    if (index === undefined) return 0;
    const bank = cachedSound(nameOf(key));
    const clip = bank ? cut(ctx, bank, key, index, skipMs) : body ? knock(ctx, random) : null;
    if (!clip || !spatialBufferCue(clip, gain, rate, p.x, p.z, body ? 3.5 : 5, range, p.mesh?.position?.y)) return 0;
    recent.push({ index, time: now });
    if (recent.length > HIT_CUTS[key].length) recent.shift();
    const duration = clip.duration / rate;
    active.push({ until: now + duration + range / SOUND_MS, gain });
    return duration;
  }

  return function playPedHit(p, speed) {
    // hurt() also fires for bullets, fists and kicks. Combat already voices
    // those hits. The car can hit a body again after the first lethal blow.
    const prev = people.get(p);
    const silent = p.state === 'dead' || p.deadT > 0 || (p.dead && prev?.dead);
    const state = prev ?? { voiceUntil: 0 };
    state.dead = !!p.dead;
    people.set(p, state);
    if (p.by === 'fist' || p.by === 'bullet' || p.cause === 'pěst' || p.cause === 'kop'
      || p.cause === 'postřelení' || !(speed > 0) || !Number.isFinite(speed)
      || !Number.isFinite(p.x) || !Number.isFinite(p.z)) return;
    const ctx = audioGraph()?.ctx;
    if (!ctx) return;
    const now = ctx.currentTime;
    const strength = unit((speed - 1.5) / 13);
    const bodyRange = 24 + strength * 58;
    const voiceRange = 54 + strength * 100;
    const proximity = gainAt(1, p.x, p.z, voiceRange);
    if (proximity < .012) return;

    // All recordings peak below .70 after decoding. Even if several victims
    // coincide at the listener, cap the sum of their source gains before pan.
    let room = 1.14;
    for (let i = active.length - 1; i >= 0; i--) {
      if (active[i].until <= now) active.splice(i, 1);
      else room -= active[i].gain;
    }
    // A distant incident should leave room for a simultaneous close one.
    const close = proximity >= .5;
    const weight = Math.min(1, .35 + 1.3 * proximity);
    const canCry = speed > 3 && !silent && now >= nextVoice && now >= state.voiceUntil;
    if (now >= nextBody && room >= .09 && p.cause === 'sražení autem') {
      const first = speed < 3 ? 0 : speed < 6 ? 2 : speed < 10 ? 4 : 7;
      const gain = Math.min(canCry ? room * .52 : room, weight * (.24 + .33 * strength) * (.93 + .07 * random()));
      const rate = 1.045 - .12 * strength + .09 * (random() - .5);
      if (layer(ctx, p, 'body', first, gain, rate, bodyRange, 0)) {
        if (close) nextBody = now + .085;
        room -= gain;
      }
    }
    if (!canCry || room < .11) return;
    const voice = voiceFor(p);
    const first = speed < 5 ? 0 : speed < 8 ? 2 : 4;
    const rate = voice.pitch * (.985 + .03 * random());
    const gain = Math.min(room, weight * (.27 + .27 * strength) * (.94 + .06 * random()));
    const skip = 25 + 55 * strength + 55 * random();
    const duration = layer(ctx, p, voice.cast, first, gain, rate, voiceRange, skip);
    if (duration) {
      if (close) nextVoice = now + .22;
      state.voiceUntil = now + Math.max(1.1, duration + .12);
    }
  };
}
