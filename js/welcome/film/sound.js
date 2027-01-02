import { audioGraph } from '../../audio.js';
import { MOBILE } from '../../mobile.js';
import { byName, filmEnd, freeShots, needsSeek, supper } from './cut.js';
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
  let family, requestedFamily = false;
  async function loadFamily() {
    requestedFamily = true;
    try {
      const response = await fetch(new URL('./montage/vecere.mp3', import.meta.url), { signal:abort.signal });
      if (!response.ok) return;
      const bytes = await response.arrayBuffer();
      if (abort.signal.aborted) return;
      const track = await audio.ctx.decodeAudioData(bytes);
      if (!abort.signal.aborted) family = track;
    } catch { /* The original reel can still play the call to dinner. */ }
  }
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
    if (name === 'hockey' && audio && !requestedFamily) loadFamily();
    score?.follow(0, name === 'hockey' && elapsed >= .27 && elapsed < 2.45);
    effects?.scene(name, elapsed);
  }
  function sync(t) {
    prepareDialogue?.();
    if (!audio) prepare();
    if (extended && !abort.signal.aborted) {
      score.follow(t);
      // The first live effect belongs to the island. Let the train enter
      // before decoding the next reel alongside the first visible city.
      if (staged && t >= byName.terminal.start) {
        // The last effect ended with the station insert. Keep dialogue
        // and score live all the way through the camera handoff.
        effects?.dispose();
        effects = family = null;
      } else if (!staged || t >= byName.arrival.end / 4) {
        prepareEffects?.();
        if (audio && !requestedFamily) loadFamily();
        const street = byName.street;
        effects?.scene(t >= street.start && t < street.end ? 'street' : null, t - street.start);
      }
    }
    if (failed || abort.signal.aborted) return;
    try {
      if (!audio) return;
      const { ctx, film } = audio;
      const dinner = extended && t >= supper.start && t < supper.end;
      const track = dinner && family ? family : buffer;
      // When the short take is missing, keep the full call to dinner
      // between the clink of the spoon and the first child's reply.
      const offset = !dinner ? t : family ? t - supper.start : t + .55;
      if (!track || ctx.state !== 'running' || offset >= track.duration) return;
      const previousDrift = drift;
      drift = source ? ctx.currentTime - start - t : 0;
      if (!source || t >= end || needsSeek(drift,previousDrift)) {
        if (source) pauseDialogue();
        source = ctx.createBufferSource();
        source.buffer = track;
        start = ctx.currentTime - t;
        if (extended) {
          // Schedule against the audio clock so even a late video frame
          // cannot let the drill or a station cue spill into the flight.
          end = freeShots.find(shot => t >= shot.start && t < shot.end)?.end ?? filmEnd;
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
        source.start(0, offset);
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
    family = buffer = null;
  }
  return {
    sync, syncInsert, pause, dispose, prepareDialogue,
    startScore: score?.startScore, pauseScore: score?.pauseScore, resumeScore: score?.resumeScore,
    pending: (videoFirst = false) => !abort.signal.aborted &&
      (!!score?.pending() || (!videoFirst && !!audio && !failed && !buffer)),
  };
}
