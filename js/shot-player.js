import { scatter } from './shot-space.js';

// The actor's own report stays in front of the listener. Give the close mic
// its own headroom so the next round needn't compete for a spatial voice.
const mixes = new WeakMap();

function playerMix(ctx, master) {
  if (mixes.has(master)) return mixes.get(master);
  const body = ctx.createBiquadFilter(), presence = ctx.createBiquadFilter();
  body.type = 'lowshelf';
  body.frequency.value = 185;
  body.gain.value = 1.4;
  presence.type = 'peaking';
  presence.frequency.value = 2900;
  presence.gain.value = 1.1;
  presence.Q.value = .77;

  // Make room for simultaneous dry and reflected peaks before the shaper.
  // Leave the attack linear up to .54. No lookahead latency or gain pumping.
  const sum = ctx.createGain(), peaks = ctx.createWaveShaper();
  sum.gain.value = .25;
  peaks.curve = Float32Array.from({ length: 4097 }, (_, i) => {
    const x = (i - 2048) / 512;
    const over = Math.abs(x) - .54;
    return over <= 0 ? x : Math.sign(x) * (.54 + .3 * Math.tanh(over / .3));
  });
  body.connect(presence).connect(sum).connect(peaks).connect(master);
  const mix = { body, sum };
  mixes.set(master, mix);
  return mix;
}

// Leave enough room for consecutive shots with overlapping stereo tails.
function closeLevel(gun) {
  if (gun.rocket) return .66;
  if (gun.bolt || gun.key === 5) return 1.19;
  if (gun.auto) return gun.key === 3 ? .91 : 1;
  return 1.11;
}

export function playPlayerShot({ ctx, master }, gun, buf, rate, space, facing, ignition) {
  const { body, sum } = playerMix(ctx, master);
  const start = ctx.currentTime;
  const level = closeLevel(gun);
  function play(buffer, volume, speed, hold = 0) {
    const src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buffer;
    src.playbackRate.value = speed;
    gain.gain.value = volume;
    src.connect(gain).connect(gun.rocket ? sum : body);
    src.onended = () => { src.disconnect(); gain.disconnect(); };
    if (hold) {
      gain.gain.setValueAtTime(volume, start + hold);
      gain.gain.exponentialRampToValueAtTime(.0001, start + hold * 2.8);
    }
    src.start(start);
    if (hold) src.stop(start + hold * 2.8);
    return gain;
  }
  const main = play(buf, level, rate);
  // Add a short attack to the motor's sustained noise.
  if (gun.rocket && ignition) play(ignition, .82, .78 * rate, .085);
  scatter(ctx, sum, main, space, gun.rocket ? .58 : .82, 18000, 0, 0, facing.x, facing.z);
}
