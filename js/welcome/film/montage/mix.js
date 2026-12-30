import { audioGraph } from '../../../audio.js';
import { hockey, descent } from '../cut.js';

// Effects only. Sirens and the street gunshot belong to live scenes.
const VIDEO = new URL('./obraz.mp3', import.meta.url);
const LIVE = new URL('./akce.mp3', import.meta.url);
const FLAT = new URL('./hokej.mp3', import.meta.url);
// Seconds in the effects bank, followed by the duration of the local shot.
const cues = {
  pursuit:[0,10.2], street:[10.5,4.5], cigarette:[16.55,3.15],
  window:[20,descent.duration], island:[32.5,2.55], station:[29,3.1],
  hockey:[0,hockey.duration],
};

export function prepareMix(signal, fail, live = false, decodeAfter) {
  const graph = audioGraph(true);
  if (!graph) return null;
  const { ctx, film } = graph;
  let buffer, source, gain, origin, heard = 0;
  let flat, requested = false;
  fetch(live ? LIVE : VIDEO, { signal })
    .then(response => {
      if (!response.ok) throw Error('Missing opening mix');
      return response.arrayBuffer();
    })
    .then(bytes => decodeAfter ? decodeAfter.then(() => bytes) : bytes)
    .then(bytes => !signal.aborted && ctx.decodeAudioData(bytes))
    .then(track => {
      if (signal.aborted) return;
      if (!(track.duration >= (live ? 36.15 : 21.55))) return fail();
      buffer = track;
    })
    .catch(() => { if (!signal.aborted) fail(); });

  // Wait for live pictures before requesting the extra dialogue. A missing
  // television track must leave the effects reel and the family intact.
  async function loadFlat() {
    requested = true;
    try {
      const response = await fetch(FLAT, { signal });
      if (!response.ok || signal.aborted) return;
      const bytes = await response.arrayBuffer();
      if (signal.aborted) return;
      const track = await ctx.decodeAudioData(bytes);
      if (!signal.aborted) flat = track;
    } catch { if (!signal.aborted) fail(); }
  }

  function stop() {
    if (source) {
      if (live) heard = ctx.currentTime - origin;
      // A context can close between readiness and source.start().
      try { source.stop(); } catch {}
      source.disconnect();
      gain?.disconnect();
      source = gain = null;
    }
  }

  function sync(t, end, track = buffer) {
    if (!track || ctx.state !== 'running' || t >= end) return;
    if (source) {
      const drift = ctx.currentTime - origin - t;
      // The decoder can seek both ways. A late live frame must never
      // replay a shot or collision that already reached the speakers.
      if (drift > -.1 && (live || drift < .1)) return;
    }
    stop();
    if (live) t = Math.max(t, heard);
    if (t >= end) return;
    const now = ctx.currentTime;
    const until = now + end - t;
    origin = now - t;
    source = ctx.createBufferSource();
    source.buffer = track;
    gain = ctx.createGain();
    source.connect(gain);
    gain.connect(film);
    // Keep an impact or siren inside its own shot even on a late frame.
    const ramp = Math.min(.02, (end - t) / 2);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + ramp);
    gain.gain.setValueAtTime(1, until - ramp);
    gain.gain.linearRampToValueAtTime(0, until);
    source.start(now, t, end - t);
  }

  let current;
  function scene(name, elapsed) {
    if (live && !requested && !signal.aborted) loadFlat();
    if (current !== name) {
      stop();
      current = name;
      heard = 0;
    }
    const cue = cues[name];
    if (!cue || elapsed < 0 || elapsed >= cue[1]) return;
    const track = name === 'hockey' ? flat : buffer;
    if (!track) return;
    try { sync(cue[0] + elapsed, cue[0] + cue[1], track); }
    catch {
      stop();
      if (name === 'hockey') flat = null;
      else buffer = null;
      fail();
    }
  }

  return {
    ready: () => !!buffer && ctx.state === 'running',
    sync, scene, stop,
    dispose() { stop(); buffer = flat = null; },
  };
}
