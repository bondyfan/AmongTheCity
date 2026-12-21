import { audioGraph, setListener } from '../audio.js';

// All short local sounds go through the game's own volume control. The city
// listener resumes on the first normal street frame.
export function boutiqueAudio(player) {
  const graph = audioGraph();
  if (!graph) return () => {};
  const { ctx, master } = graph;
  setListener(player.pos.x, player.pos.z, undefined, undefined, { inside: true, hz: 760, gain: 0.21 });
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.45), ctx.sampleRate);
  const a = noise.getChannelData(0);
  for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
  function play(source, t, level, len) {
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(level, t + len * 0.17);
    env.gain.exponentialRampToValueAtTime(0.0001, t + len);
    source.connect(env);
    env.connect(master);
  }
  function rustle(hz, level, len) {
    const t = ctx.currentTime;
    const source = ctx.createBufferSource(),
      filter = ctx.createBiquadFilter();
    source.buffer = noise;
    filter.type = 'bandpass';
    filter.frequency.value = hz;
    filter.frequency.exponentialRampToValueAtTime(hz * 0.56, t + len);
    source.connect(filter);
    play(filter, t, level, len);
    source.start(t);
    source.stop(t + len);
  }
  function chime(hz, delay) {
    const note = ctx.createOscillator(),
      t = ctx.currentTime + delay;
    note.frequency.value = hz;
    play(note, t, 0.026, 0.55);
    note.start(t);
    note.stop(t + 0.55);
  }
  let stride = 0,
    open = false,
    entered = false;
  return (s) => {
    if (!entered && s.z < 6.65) {
      entered = true;
      chime(987, 0);
      chime(784, 0.14);
    }
    if (open !== s.open > 0.5) {
      open = s.open > 0.5;
      rustle(open ? 2600 : 2010, 0.071, 0.42);
    }
    const step = Math.floor(s.stride / 1.09);
    if (step !== stride) {
      stride = step;
      rustle(157 + (step % 3) * 16, s.z < -3 ? 0.029 : 0.056, 0.14);
    }
  };
}
