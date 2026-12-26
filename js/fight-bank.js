import { audioGraph, cachedSound, spatialBufferCue, speakingNow, warmSounds } from './audio.js';
import { CUTS } from './fight-cuts.js';

export const FIGHT_SOUNDS = Object.freeze(Object.keys(CUTS).map(key => 'fists/' + key));

// Shuffle without replacement. Keep the last take out of the first slot
// across refills, including when two people share a voice.
export function takePicker(random) {
  const decks = new Map();
  return marks => {
    let deck = decks.get(marks);
    if (!deck) {
      deck = { indices: Array.from({ length: marks.length - 1 }, (_, i) => i), next: 0 };
      decks.set(marks, deck);
    }
    const a = deck.indices;
    if (!deck.next) {
      const last = deck.last;
      for (let i = a.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1));
        [a[i], a[j]] = [a[j], a[i]];
      }
      if (a[0] === last && a.length > 1) [a[0], a[1]] = [a[1], a[0]];
    }
    const i = a[deck.next];
    deck.next = (deck.next + 1) % a.length;
    deck.last = i;
    return i;
  };
}

function excerpt(ctx, source, marks, index) {
  const sr = source.sampleRate;
  const from = Math.round(marks[index] * sr / 1000);
  const end = Math.min(source.length, Math.round(marks[index + 1] * sr / 1000));
  if (end <= from) return null;
  const clip = ctx.createBuffer(1, end - from, sr);
  clip.getChannelData(0).set(source.getChannelData(0).subarray(from, end));
  return clip;
}

// A very cold connection must not replay several old hits when it catches up.
// Keep only a tiny dry transient until the matching recording is ready.
function transient(ctx, air, hard) {
  const sr = ctx.sampleRate, clip = ctx.createBuffer(1, Math.round(sr * .13), sr);
  const a = clip.getChannelData(0);
  let noise = 0;
  for (let i = 0; i < a.length; i++) {
    const t = i / sr;
    noise += .24 * (Math.random() * 2 - 1 - noise);
    a[i] = air ? noise * .52 * Math.sin(Math.PI * i / a.length) ** 2 :
      (.51 * Math.sin(t * (hard ? 490 : 780) + 2.7 * (1 - Math.exp(-t * 160))) +
      noise * Math.exp(-t * 95)) * Math.exp(-t * 44) * Math.min(1, t * 850);
  }
  return clip;
}

export function fightBank(audio, random = Math.random) {
  const pick = takePicker(random);
  const loaded = new Set();
  const fallback = new Map();
  const clock = () => audioGraph()?.ctx.currentTime;
  const warm = key => {
    if (loaded.has(key) || !audioGraph()) return;
    warmSounds(['fists/' + key]);
    loaded.add(key);
  };

  function play(bank, key, gain, point, range) {
    const { x, z, y } = point;
    const ctx = audioGraph()?.ctx;
    const air = key === 'air' || key === 'whiff';
    if (!ctx) {
      // Lightweight callers without the game's audio graph.
      if (air) audio?.sfxAt?.('fight_swing_1', gain, x, z, range);
      return 0;
    }
    const source = cachedSound('fists/' + bank);
    let clip;
    if (source) {
      const marks = CUTS[bank][key];
      clip = excerpt(ctx, source, marks, pick(marks));
    } else {
      warm(bank);
      if (!air && (bank !== 'contact' || key === 'snap')) return 0;
      const hard = key === 'hook' || key === 'kick';
      const id = air ? 'air' : hard ? 'hard' : 'light';
      if (!fallback.has(id)) fallback.set(id, transient(ctx, air, hard));
      clip = fallback.get(id);
    }
    if (!clip || !spatialBufferCue(clip, gain, 1, x, z, 4, range, y)) return 0;
    return clip.duration;
  }
  return { clock, warm, speaking: speakingNow, play(...args) {
    try { return play(...args); } catch { return 0; }
  } };
}
