import { audioGraph } from '../../audio.js';
import { byName, freeCaptions, ease, filmEnd } from './cut.js';

// One continuous edit of the clean 100 BPM Mezi městy instrumental.
// The first 19.2 s are intact. The following phrases start on bars
// 9, 16, 18, 24, 31 and 37. Only the opening contains the intro.
const SCORE = new URL('./montage/mezi-mesty.mp3', import.meta.url);
const INTRO = 1.12, STATION = 1, NORMAL = .72;
const stationEnd = byName.arrival.end;
const LOOP_IN = 73.2, LOOP_OUT = 87.6;

export function prepareScore(signal) {
  let graph, buffer, source, gain, origin, offset = 0, target = INTRO;
  let intro = true, fadeInEnd;
  let requested = false, paused = false, failed = false;

  function prepare() {
    if (graph || failed || signal.aborted) return;
    graph = audioGraph(true);
    if (!graph) return;
    const { ctx } = graph;
    ctx.addEventListener?.('statechange', play, { signal });
    fetch(SCORE, { signal, priority:'high' })
      .then(response => {
        if (!response.ok) throw Error('Missing opening instrumental');
        return response.arrayBuffer();
      })
      .then(bytes => !signal.aborted && ctx.decodeAudioData(bytes))
      .then(track => {
        if (signal.aborted) return;
        if (!(track.duration > LOOP_OUT)) throw Error('Incomplete opening instrumental');
        buffer = track;
        play();
      })
      .catch(() => { failed = true; });
  }

  function play() {
    if (!requested || paused || signal.aborted || failed || source || !buffer) return;
    const { ctx, film } = graph;
    if (ctx.state !== 'running') return;
    try {
      const now = ctx.currentTime;
      source = ctx.createBufferSource();
      source.buffer = buffer;
      // Only a delayed handoff reaches this matched six-bar extension.
      source.loop = true;
      source.loopStart = LOOP_IN;
      source.loopEnd = LOOP_OUT;
      gain = ctx.createGain();
      source.connect(gain);
      gain.connect(film);
      fadeInEnd = now + .025;
      gain.gain.setValueAtTime(0, now);
      gain.gain.linearRampToValueAtTime(target, fadeInEnd);
      source.start(now, offset);
      origin = now - offset;
    } catch {
      failed = true;
      stop();
    }
  }

  function stop() {
    if (!source) return;
    try { source.stop(); } catch {}
    source.disconnect();
    gain?.disconnect();
    source = gain = null;
  }

  // Only an actual pause of the film touches the transport. Local edits
  // affect gain, never the offset, even when a whole scene is unavailable.
  function pauseScore() {
    paused = true;
    if (!source) return;
    offset = graph.ctx.currentTime - origin;
    if (offset >= LOOP_OUT) offset = LOOP_IN + (offset - LOOP_OUT) % (LOOP_OUT - LOOP_IN);
    stop();
  }

  function follow(t, fan = false) {
    if (requested && !graph) prepare();
    // The opening video starts the score before the first live cue.
    // Later inserts also pass zero, including the hockey dialogue.
    if (t > 0 || fan) intro = false;
    let level = intro ? INTRO : NORMAL;
    if (t > 0 && t < stationEnd) {
      level = STATION + (NORMAL - STATION) * ease(t, stationEnd - .8, stationEnd - .1);
    }
    // The dinner now starts at the train's out point on the source reel.
    // Its lead-in is behind the corner, several cuts after the train.
    const line = fan || freeCaptions.some(([a,b]) =>
      t >= (a === stationEnd ? a : a - .16) && t < b + .06);
    const next = (line ? .47 : level) * (1 - .98 * ease(t, filmEnd - 2.45, filmEnd));
    if (next === target || (next !== NORMAL && Math.abs(next - target) < .003)) return;
    target = next;
    // Without video, the station cue can arrive on the same tick as play().
    gain?.gain.setTargetAtTime(next, Math.max(graph.ctx.currentTime, fadeInEnd), line ? .055 : .13);
  }

  prepare();
  return {
    startScore() { requested = true; prepare(); play(); },
    pauseScore,
    resumeScore() { paused = false; prepare(); play(); },
    follow,
    pending: () => !!graph && !failed && !buffer && !signal.aborted,
    dispose() { stop(); buffer = null; },
  };
}
