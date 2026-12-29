import { audioGraph } from '../../audio.js';
import { MOBILE } from '../../mobile.js';
import { byName, filmEnd, shots, needsSeek } from './cut.js';
import { prepareScore } from './score.js';
import { prepareMix } from './montage/mix.js';

// The dialogue reel follows the live edit. The instrumental runs on its
// own audio clock from the first visible frame through the handoff.
export function soundtrack(extended = false, mobile = MOBILE) {
  const abort = new AbortController();
  const score = extended ? prepareScore(abort.signal) : null;
  // Start the transfers on the original gesture. Keep the live reels
  // compressed through the first city upload. Dialogue is needed on the
  // train, and the first live effect follows the train's 6.6 s shot.
  let prepareDialogue, prepareEffects;
  const staged = extended && mobile;
  const dialogue = staged && new Promise(resolve => { prepareDialogue = resolve; });
  const live = staged && new Promise(resolve => { prepareEffects = resolve; });
  let effects, envelope, end = filmEnd;
  let audio, buffer, source, start, failed = false, drift = 0;
  function pause() {
    effects?.stop();
    pauseDialogue();
  }
  function pauseDialogue() {
    drift = 0;
    if (source) {
      try { source.stop(); } catch {}
      source.disconnect();
      source = null;
      envelope?.disconnect();
      envelope = null;
    }
  }
  function prepare() {
    if (audio || failed || abort.signal.aborted) return;
    audio = audioGraph(true);
    if (!audio) return;
    if (extended) effects = prepareMix(abort.signal, () => {}, true, live);
    fetch(new URL('./mesto.mp3', import.meta.url), { signal: abort.signal, priority: 'high' })
      .then(r => {
        if (!r.ok) throw Error('Missing film audio');
        return r.arrayBuffer();
      })
      .then(data => dialogue ? dialogue.then(() => data) : data)
      .then(data => !abort.signal.aborted && audio.ctx.decodeAudioData(data))
      .then(track => { if (!abort.signal.aborted) buffer = track; })
      .catch(() => { failed = true; });
  }
  prepare();
  function syncInsert(name, elapsed) {
    if (abort.signal.aborted) return;
    prepareEffects?.();
    if (!audio) prepare();
    score?.follow(0);
    effects?.scene(name, elapsed);
  }
  function sync(t) {
    prepareDialogue?.();
    prepareEffects?.();
    if (!audio) prepare();
    if (extended && !abort.signal.aborted) {
      score.follow(t);
      const street = byName.street;
      effects?.scene(t >= street.start && t < street.end ? 'street' : null, t - street.start);
    }
    if (failed || abort.signal.aborted) return;
    try {
      if (!audio) return;
      const { ctx, film } = audio;
      if (!buffer || ctx.state !== 'running' || t >= buffer.duration) return;
      const previousDrift = drift;
      drift = source ? ctx.currentTime - start - t : 0;
      if (!source || t >= end || needsSeek(drift,previousDrift)) {
        if (source) pauseDialogue();
        source = ctx.createBufferSource();
        source.buffer = buffer;
        start = ctx.currentTime - t;
        if (extended) {
          // Schedule against the audio clock so even a late video frame
          // cannot let the drill or a station cue spill into the flight.
          end = shots.find(shot => t >= shot.start && t < shot.end)?.end ?? filmEnd;
          envelope = ctx.createGain();
          const now = ctx.currentTime, until = start + end;
          const ramp = Math.min(.035, (end - t) / 2);
          envelope.gain.setValueAtTime(0, now);
          envelope.gain.linearRampToValueAtTime(1, now + ramp);
          envelope.gain.setValueAtTime(1, until - ramp);
          envelope.gain.linearRampToValueAtTime(0, until);
          source.connect(envelope);
          envelope.connect(film);
        } else source.connect(film);
        source.start(0, t);
        if (extended) source.stop(start + end);
      }
    } catch {
      failed = true;
      pauseDialogue();
    }
  }
  function dispose() {
    abort.abort();
    prepareDialogue?.();
    prepareEffects?.();
    pause();
    score?.dispose();
    effects?.dispose();
    buffer = null;
  }
  return {
    sync, syncInsert, pause, dispose, prepareDialogue,
    startScore: score?.startScore, pauseScore: score?.pauseScore, resumeScore: score?.resumeScore,
    pending: () => !abort.signal.aborted && (!!score?.pending() || (!!audio && !failed && !buffer)),
  };
}
