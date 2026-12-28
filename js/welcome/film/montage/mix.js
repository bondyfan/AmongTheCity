import { audioGraph, storyDuck } from '../../../audio.js';

// Effects only. Sirens and the street gunshot belong to live scenes.
const VIDEO = new URL('./obraz.mp3', import.meta.url);
const LIVE = new URL('./akce.mp3', import.meta.url);
// Seconds in the effects bank, followed by the duration of the local shot.
const cues = {
  pursuit:[0,10.2], street:[10.5,4.5], cigarette:[16.55,3.15],
  window:[20,3.8], island:[32.5,2.55], station:[29,3.1],
};

export function prepareMix(signal, fail, live = false) {
  const graph = audioGraph(true);
  if (!graph) return null;
  const { ctx, dry } = graph;
  let buffer, source, gain, origin, ducked = false, heard = 0;
  fetch(live ? LIVE : VIDEO, { signal })
    .then(response => {
      if (!response.ok) throw Error('Missing opening mix');
      return response.arrayBuffer();
    })
    .then(bytes => !signal.aborted && ctx.decodeAudioData(bytes))
    .then(track => {
      if (signal.aborted) return;
      if (!(track.duration >= (live ? 36.15 : 21.55))) return fail();
      buffer = track;
    })
    .catch(() => { if (!signal.aborted) fail(); });

  function stop() {
    if (ducked) {
      storyDuck(0);
      ducked = false;
    }
    if (source) {
      if (live) heard = ctx.currentTime - origin;
      // A context can close between readiness and source.start().
      try { source.stop(); } catch {}
      source.disconnect();
      gain?.disconnect();
      source = gain = null;
    }
  }

  function sync(t, end) {
    if (!buffer || ctx.state !== 'running' || t >= end) return;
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
    source.buffer = buffer;
    gain = ctx.createGain();
    source.connect(gain);
    gain.connect(dry);
    // Keep an impact or siren inside its own shot even on a late frame.
    const ramp = Math.min(.02, (end - t) / 2);
    gain.gain.setValueAtTime(0, now);
    gain.gain.linearRampToValueAtTime(1, now + ramp);
    gain.gain.setValueAtTime(1, until - ramp);
    gain.gain.linearRampToValueAtTime(0, until);
    source.start(now, t, end - t);
    if (!live) {
      storyDuck(.84);
      ducked = true;
    }
  }

  let current;
  function scene(name, elapsed) {
    if (current !== name) {
      stop();
      current = name;
      heard = 0;
    }
    const cue = cues[name];
    if (!cue || elapsed < 0 || elapsed >= cue[1]) return;
    try { sync(cue[0] + elapsed, cue[0] + cue[1]); }
    catch { stop(); buffer = null; fail(); }
  }

  return {
    ready: () => !!buffer && ctx.state === 'running',
    sync, scene, stop,
    dispose() { stop(); buffer = null; },
  };
}
