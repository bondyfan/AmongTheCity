import { audioGraph, gainAt, panAt } from './audio.js';

// Measured cycle and horn partial spacing, Czech Police Cruiser Siren Demo
// (cCM5F2y30xE, 0:00.54 and 0:39.4). Synthesized from phase, no samples.
const RATE = 24000;
const TAU = 2 * Math.PI;
const banks = new WeakMap();

function wail(t) {
  // Opposite, slightly bowed ramps. Each half starts steeply. Their
  // combined phase is an integer number of cycles at the four-second seam.
  const u = (t % 2) / 2;
  const sweep = u * (1.29 - .29 * u);
  const phase = 2 * (1.29 * u*u/2 - .29 * u*u*u/3);
  const top = 2 * 696 + 1248 * (1.29 - .29 * 2/3);
  const up = t < 2;
  const f = up ? 696 + 1248*sweep : 1944 - 1248*sweep;
  const p = TAU * (up ? 696*t + 1248*phase : top + 1944*(t-2) - 1248*phase);
  // Upper midrange projection of the horn, with a much stronger third
  // harmonic at the low end and a second harmonic near the crest.
  const edge = Math.exp(-(((3*f-2340)/510)**2));
  return .69*Math.sin(p) + .13*Math.sin(2*p+.23) + (.038+.21*edge)*Math.sin(3*p)
    + .034*Math.sin(4*p+.7) + .02*Math.sin(5*p);
}

function horn(t) {
  // A low pulse train projected through the same narrow speaker. Adjacent
  // partials beat at 76 Hz, with the strongest pair around 1.07 and 1.68 kHz.
  const p = TAU * (76.4*t - 2.8*t*t - .037*Math.exp(-t*150));
  return .21*Math.sin(13*p) + .32*Math.sin(14*p+.3) + .17*Math.sin(17*p)
    + .21*Math.sin(18*p+.4) + .29*Math.sin(20*p+1.1) + .39*Math.sin(22*p+2)
    + .29*Math.sin(23*p-.6) + .14*Math.sin(27*p) + .1*Math.sin(31*p);
}

export function sirenBuffer(ctx, bark = false) {
  if (!banks.has(ctx)) banks.set(ctx, []);
  const bank = banks.get(ctx), index = Number(bark);
  if (bank[index]) return bank[index];
  const buffer = ctx.createBuffer(1, RATE * (bark ? .52 : 4), RATE);
  const data = buffer.getChannelData(0);
  for (let i=0; i<data.length; i++) {
    const t = i / RATE;
    data[i] = bark ? .95 * Math.tanh(1.95 * horn(t)) * Math.min(1,t/.006,(.52-t)/.028) : wail(t);
  }
  return bank[index] = buffer;
}

export function responding(u) {
  return !u.free && !u.release && !u.dead && u.mode !== 'parked' && u.car?.siren && !u.car.driver?.dead;
}

// A foot officer, a stationary roadblock or a car approaching head-on
// cannot start the driver's deadline. One clock even with overlapping units.
export function followingPatrol(units, p) {
  for (const u of units) {
    if (!responding(u) || !u.sees || u.cordon || Math.abs(u.speed) < .5) continue;
    const dx = p.x-u.x, dz = p.z-u.z;
    if (dx*dx + dz*dz > 88*88) continue;
    if ((dx*p.fx + dz*p.fz) * Math.sign(p.car.speed) < -3) continue;
    if ((dx*Math.sin(u.heading) + dz*Math.cos(u.heading))*u.speed <= 0) return u;
  }
  return null;
}

export function policeWarning(range) {
  let voice;
  function stop() {
    if (!voice) return;
    const {ctx, gain, source} = voice;
    const t = ctx.currentTime;
    gain.gain.cancelScheduledValues(t);
    gain.gain.setTargetAtTime(0,t,.009);
    source.stop(t+.055);
    voice = null;
  }

  function update(p, bark = false) {
    const bus = p && audioGraph();
    const volume = bus && gainAt(.15,p.x,p.z,range);
    if (!volume) return stop();
    const {ctx, exterior} = bus;
    const now = ctx.currentTime;
    if (voice && (voice.ctx !== ctx || bark || now >= voice.end)) stop();
    if (!voice) {
      const source = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
      source.buffer = sirenBuffer(ctx,bark);
      source.loop = !bark;
      gain.gain.value = 0;
      source.connect(gain).connect(pan).connect(exterior);
      source.onended = () => { source.disconnect(); gain.disconnect(); pan.disconnect(); };
      source.start(now);
      voice = {ctx,source,gain,pan,end:bark ? now+source.buffer.duration : Infinity};
    }
    voice.pan.pan.setTargetAtTime(panAt(p.x,p.z),now,.04);
    const level = voice.gain.gain;
    level.cancelScheduledValues(now);
    level.setTargetAtTime(volume,now,bark ? .004 : .013);
    // Silence even when the game stops ticking with the menu open.
    level.setTargetAtTime(0,now+.21,.06);
  }
  return {update,stop};
}
