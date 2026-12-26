import { audioGraph, storyDuck } from '../../audio.js';
import { ease, filmEnd, needsSeek } from './cut.js';

// One original mix, on the game's existing volume-controlled dialogue bus.
// No per-line network round trips or independent timers. A late decoder
// joins the current shot, including when a whole scene has been omitted.
export function soundtrack() {
  const abort = new AbortController();
  let audio, buffer, source, start, failed = false, duck = 0, drift = 0;
  function pause() {
    drift = 0;
    if (source) {
      source.stop();
      source.disconnect();
      source = null;
    }
    if (duck) storyDuck(duck = 0);
  }
  function prepare() {
    if (audio || failed || abort.signal.aborted) return;
    audio = audioGraph(true);
    if (!audio) return;
    fetch(new URL('./mesto.mp3', import.meta.url), { signal: abort.signal, priority: 'high' })
      .then(r => {
        if (!r.ok) throw Error('Missing film audio');
        return r.arrayBuffer();
      })
      .then(data => audio.ctx.decodeAudioData(data))
      .then(track => { if (!abort.signal.aborted) buffer = track; })
      .catch(() => { failed = true; });
  }
  prepare();
  function sync(t) {
    if (failed || abort.signal.aborted) return;
    try {
      if (!audio) prepare();
      if (!audio) return;
      const { ctx, dry } = audio;
      if (!buffer || ctx.state !== 'running' || t >= buffer.duration) return;
      const previousDrift = drift;
      drift = source ? ctx.currentTime - start - t : 0;
      if (!source || needsSeek(drift,previousDrift)) {
        pause();
        source = ctx.createBufferSource();
        source.buffer = buffer;
        source.connect(dry);
        start = ctx.currentTime - t;
        source.start(0, t);
      }
      const level = (t > 6.4 && t < 13.5 ? 1 : .72) * (1 - ease(t, filmEnd - 3.4, filmEnd - .1));
      if (Math.abs(level - duck) > .01) storyDuck(duck = level);
    } catch {
      failed = true;
      pause();
    }
  }
  function dispose() {
    abort.abort();
    pause();
    buffer = null;
  }
  return { sync, pause, dispose, pending: () => !!audio && !failed && !buffer };
}
