// One running voice per airframe. The jet carrying passengers has a separate
// life cycle in flight-sound.js. The context and decoded samples belong to audio.js.
import { mainHz, tailRatio } from './rpm.js';

const unit = x => Math.min(1, Math.max(0, x));
const windLoops = new WeakMap();

// Fold the first 300 ms over the end, then start playback after the overlap.
// The last sample is followed by its actual neighbour in the source recording.
export function windLoop(ctx, buf) {
  if (windLoops.has(buf)) return windLoops.get(buf);
  const n = Math.min(Math.floor(buf.length / 4), Math.floor(ctx.sampleRate * 0.3));
  const len = buf.length - n,
    out = ctx.createBuffer(buf.numberOfChannels, len, buf.sampleRate);
  for (let i = 0; i < buf.numberOfChannels; i++) {
    const a = buf.getChannelData(i),
      b = out.getChannelData(i);
    b.set(a.subarray(n));
    for (let j = 0; j < n; j++) {
      const u = ((j / (n - 1)) * Math.PI) / 2;
      b[len - n + j] = a[len + j] * Math.cos(u) + a[j] * Math.sin(u);
    }
  }
  windLoops.set(buf, out);
  return out;
}

function voice(ctx, bus, jet, noise, load, remote) {
  const sources = new Set(),
    birth = ctx.currentTime;
  let closed = false,
    doppler = 1;
  function gain(dest, value = 0) {
    const g = ctx.createGain();
    g.gain.value = value;
    g.connect(dest);
    return g;
  }
  function filter(dest, type, hz, q) {
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = hz;
    f.Q.value = q;
    f.connect(dest);
    return f;
  }
  function start(src, dest) {
    sources.add(src);
    src.connect(dest);
    src.onended = () => {
      sources.delete(src);
      src.disconnect();
    };
    src.start();
    return src;
  }
  function move(param, x, tau = 0.075) {
    param.setTargetAtTime(x, ctx.currentTime, tau);
  }
  const pan = ctx.createStereoPanner();
  pan.connect(bus);
  const out = gain(pan),
    air = filter(out, 'lowpass', 4600, -2);
  function tone(dest, harmonics, level = 0) {
    const g = gain(dest, level),
      src = ctx.createOscillator();
    src.setPeriodicWave(
      ctx.createPeriodicWave(Float32Array.from([0, ...harmonics]), new Float32Array(harmonics.length + 1))
    );
    src.frequency.value = 0;
    start(src, g);
    return (hz, value, tau) => {
      move(src.frequency, hz * doppler, tau);
      if (value !== undefined) move(g.gain, value, tau);
    };
  }
  function band(hz, q, dest = air) {
    const g = gain(dest),
      f = filter(g, 'bandpass', hz, q),
      src = ctx.createBufferSource();
    src.buffer = noise;
    src.loop = true;
    src.playbackRate.value = 0.9 + Math.random() * 0.2;
    start(src, f);
    return (freq, value, tau) => {
      move(f.frequency, freq, tau);
      move(g.gain, value, tau);
    };
  }
  // Startup and the brakes go through the same envelope as the engine, so an
  // exit during decode cannot leave a recording playing on its own.
  async function sample(name, volume, hz, rate, loop = false) {
    const buf = await load(name);
    if (!buf || closed || (!loop && ctx.currentTime - birth > 1.3)) return;
    const src = ctx.createBufferSource();
    src.buffer = loop ? windLoop(ctx, buf) : buf;
    src.playbackRate.value = rate;
    src.loop = loop;
    const f = filter(volume, 'lowpass', hz, -2);
    start(src, f);
    if (!loop) {
      const dur = buf.duration / rate,
        t = ctx.currentTime;
      volume.gain.setTargetAtTime(0, t + dur * 0.56, dur * 0.103);
    }
  }
  const wind = gain(air);
  const rush = band(1400, 0.48);
  const low = band(100, 0.65);
  let drive;
  if (jet) {
    const spool = tone(air, [1, 0.21, 0.068, 0.025]);
    const blades = tone(air, [1, 0.14]);
    const blast = band(410, 0.48);
    const rumble = gain(air);
    const flame = band(109, 0.39, rumble);
    const buffet = tone(rumble.gain, [1, 0.3, 0.11], 0.19);
    const brake = gain(air);
    let brakeSound;
    if (!remote) {
      sample('jet_start', gain(air, 0.245), 3500, 0.93);
      sample('jet_wind', wind, 7600, 1, true);
      load('jet_brake').then(buf => {
        if (!closed) brakeSound = buf;
      });
    }
    let braking = false,
      brakeSource;
    drive = (v, sp, brakeOn) => {
      const th = remote ? unit(0.27 + sp) : v.throttle;
      const rpm = unit((ctx.currentTime - birth) / 2.6 + th * 0.68 + (remote ? 1 : 0));
      const after = remote ? sp > 0.66 : v.reheat;
      const g = v.gLoad ?? 0;
      spool(240 + rpm * (440 + th * 1040), 0.022 * rpm * (1 - 0.36 * th), 0.22);
      blades(1320 + rpm * (780 + th * 1410), 0.006 * rpm, 0.23);
      low(90 + th * 58, 0.28 * rpm + 0.66 * th);
      rush(1150 + th * 740, 0.034 * rpm + 0.056 * th + 0.041 * sp);
      blast(316 + th * 326, 0.111 * rpm + 0.239 * th, 0.14);
      flame(124 + sp * 71, after ? 1.27 : 0, after ? 0.045 : 0.24);
      buffet(11.9 + sp * 6);
      move(rumble.gain, after ? 0.91 : 0, 0.085);
      move(wind.gain, unit(sp * 1.35) * (0.44 + 0.21 * g), 0.17);
      if (brakeOn && !braking && brakeSound) {
        brakeSource?.stop();
        const src = ctx.createBufferSource();
        src.buffer = brakeSound;
        brakeSource = start(src, brake);
      }
      braking = brakeOn;
      move(brake.gain, brakeOn ? 0.197 : 0, 0.057);
    };
  } else {
    const engine = tone(air, [0.72, 1, 0.6, 0.35, 0.29, 0.21, 0.08, 0.04]);
    const piston = band(251, 0.95);
    const chop = gain(air, 0.41),
      slap = band(161, 0.79, chop);
    const thump = tone(air, [0.05, 0.34, 1, 0.8, 0.42, 0.3, 0.11, 0.08]);
    const pulse = tone(chop.gain, [1, 0.88, 0.71, 0.55, 0.37, 0.22, 0.1], 1.28);
    const tail = tone(air, [1, 0.48, 0.23, 0.26, 0.074]);
    const tailAir = band(611, 1.3);
    const belt = tone(air, [1, 0.38]);
    if (!remote) sample('heli_start', gain(air, 0.113), 720, 0.68);
    drive = (v, sp) => {
      const r = remote ? 0.965 : unit(v.rotorSpeed / 62),
        hz = mainHz * r * 2;
      const power = remote
        ? 0.68
        : unit((v.airborne ? 0.41 : 0.06) + v.vy * 0.043 + sp * 0.51 + Math.abs(v.roll) * 0.7);
      const run = unit((ctx.currentTime - birth) * 1.6);
      // Four-cylinder, four-stroke. Governor holds RPM under collective,
      // but cylinder pressure, intake colour and blade slap change with load.
      const firing = (28 + 55 * r + power * 1.05) * run;
      engine(firing, run * (0.062 + 0.043 * r + 0.065 * power));
      piston(196 + firing * 1.9, run * (0.138 + 0.19 * r + 0.155 * power));
      low(100 + power * 46, 0.14 + power * 0.33);
      pulse(hz);
      slap(126 + power * 91, r * (0.57 + power * 0.72));
      thump(hz, r * (0.08 + 0.116 * power));
      tail(hz * tailRatio, 0.036 * r);
      tailAir(450 + 452 * r, r * 0.083);
      belt(480 + firing * 6, 0.007 * r);
      rush(920 + sp * 610, 0.036 * r + 0.146 * sp);
    };
  }
  let flyby,
    passed = false;
  if (remote && jet)
    load('jet_flyby').then(buf => {
      if (!closed) flyby = buf;
    });
  return {
    set(v, d, inside, side, brake, approach = 0) {
      doppler = 1 + Math.max(-0.25, Math.min(0.3, approach / 370));
      if (flyby && !passed && d < 200 && approach > 55) {
        const src = ctx.createBufferSource();
        src.buffer = flyby;
        start(src, gain(air, 0.255));
        passed = true;
      }
      if (d > 320) passed = false;
      const speed = remote ? Math.abs(v.sp) : jet ? v.speed : Math.hypot(v.vx, v.vz);
      const sp = unit(speed / (jet ? 690 : 62));
      const radius = jet ? 55 : 29;
      const k = inside ? 1 : 1 / Math.sqrt(1 + (d / radius) ** 2);
      move(out.gain, inside ? 0.74 : 1.04 * k, 0.09);
      move(air.frequency, inside ? (jet ? 1460 : 1160) : 500 + 7900 * k, 0.14);
      move(pan.pan, side, 0.12);
      drive(v, sp, brake);
    },
    stop() {
      closed = true;
      const t = ctx.currentTime;
      out.gain.cancelScheduledValues(t);
      out.gain.setTargetAtTime(0, t, 0.031);
      for (const src of sources) src.stop(t + 0.19);
      // All input sources have a scheduled stop, including LFOs. The rest
      // of this unreferenced graph can be collected once the fade is over.
    },
  };
}

export function createAircraftMix({ ctx, master, exterior }, load, noise, duck) {
  let current = null,
    pilot = null,
    nearby = null,
    other = null,
    kind = null;
  return (own, inside, camera, remotes, braking) => {
    const eye = camera.position;
    if (current !== own) {
      pilot?.stop();
      pilot = null;
      current = own;
      if (own) pilot = voice(ctx, master, own.rotorSpeed === undefined, noise, load, false);
      else duck(0);
    }
    if (own) {
      pilot.set(own, eye.distanceTo(own.mesh.position), inside, 0, braking);
      duck(own.rotorSpeed === undefined ? Math.max(0.35, own.throttle) : unit(own.rotorSpeed / 62));
    }
    // Receive only the nearest pilot. Keep the existing wire format and
    // ignore passengers and stale snapshots. Near misses are heard outdoors.
    let uid = null,
      v = null,
      d = 650;
    if (remotes?.size)
      for (const [id, r] of remotes) {
        const a = r.state?.veh;
        if (!a || id === own?.uid || a.st > 0 || a.dead || (a.k !== 'jet' && a.k !== 'heli') || performance.now() - r.lastSeen > 1500) continue;
        if (!Number.isFinite(a.sp) || (a.k === 'jet' && a.sp < 5)) continue;
        const distance = Math.hypot(a.x - eye.x, a.y - eye.y, a.z - eye.z);
        if (distance < d) {
          uid = id;
          v = a;
          d = distance;
        }
      }
    if (uid !== nearby || kind !== (v?.k ?? null)) {
      other?.stop();
      other = null;
      nearby = uid;
      kind = v?.k ?? null;
      if (v) other = voice(ctx, exterior, kind === 'jet', noise, load, true);
    }
    if (other) {
      const m = camera.matrixWorld.elements;
      const side = ((v.x - eye.x) * m[0] + (v.z - eye.z) * m[2]) / Math.max(1, d);
      const heading = Number.isFinite(v.h) ? v.h : 0;
      const approach =
        (v.sp * ((v.x - eye.x) * Math.sin(heading) + (v.z - eye.z) * Math.cos(heading))) / Math.max(1, d);
      other.set(v, d, false, Math.max(-1, Math.min(1, side)), false, approach);
    }
  };
}
