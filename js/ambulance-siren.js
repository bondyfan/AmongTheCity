import { audioGraph, panAt } from './audio.js';
import { airCutoff, distanceGain, SOUND_MS, wetFor } from './spatialsfx.js';

const buffers = new WeakMap();

// Two alternating horns. Each valve opens a little below pitch and the old
// horn rings into the next attack, including across the loop boundary.
export function ambulanceBuffer(ctx) {
  if (buffers.has(ctx)) return buffers.get(ctx);
  const rate = 24000, beat = rate*.4;
  const buffer = ctx.createBuffer(1,2*beat,rate);
  const data = buffer.getChannelData(0);
  for (const [offset,hz] of [[0,465],[beat,620]]) {
    for (let i=0; i<beat+rate*.024; i++) {
      const t = i/rate;
      const phase = 2*Math.PI*hz*(t-.0007*(1-Math.exp(-t*85)));
      const attack = Math.min(1,t/.006);
      const tail = Math.exp(-Math.max(0,t-.4)*210);
      // The speaker projects the upper midrange, particularly 1.8 kHz.
      const tone = .57*Math.sin(phase) + .21*Math.sin(2*phase+.3)
        + (hz===620 ? .34 : .22)*Math.sin(3*phase) + (hz===465 ? .21 : .08)*Math.sin(4*phase+.8)
        + .08*Math.sin(5*phase) + .045*Math.sin(7*phase+.4);
      data[(offset+i)%data.length] += tone*attack*tail*.82;
    }
  }
  buffers.set(ctx,buffer);
  return buffer;
}

// One moving voice for the nearest response. Both the direct sound and
// the short street reflection pass through windows, doors and cabin glass.
export function ambulanceWarning(range, graph = audioGraph) {
  let voice = null;
  function stop() {
    if (!voice) return;
    const {ctx,level,source} = voice;
    const now = ctx.currentTime;
    level.gain.cancelScheduledValues(now);
    level.gain.setTargetAtTime(0,now,.014);
    source.stop(now+.08);
    voice = null;
  }

  function start({ctx,exterior}, now) {
    const source = ctx.createBufferSource(), level = ctx.createGain();
    const air = ctx.createBiquadFilter(), pan = ctx.createStereoPanner();
    const delay = ctx.createDelay(.1), echo = ctx.createGain();
    source.buffer = ambulanceBuffer(ctx);
    source.loop = true;
    level.gain.value = echo.gain.value = 0;
    air.type = 'lowpass';
    air.Q.value = -3;
    delay.delayTime.value = .071;
    source.connect(level).connect(air).connect(pan).connect(exterior);
    air.connect(delay).connect(echo).connect(exterior);
    source.onended = () => {
      for (const node of [source,level,air,pan,delay,echo]) node.disconnect();
      if (voice?.source === source) voice = null;
    };
    source.start(now);
    return {ctx,source,level,air,pan,echo};
  }

  function update(unit,d,dt) {
    const bus = unit && d>=0 && d<range && graph();
    if (!bus) return stop();
    const now = bus.ctx.currentTime;
    if (voice && (voice.ctx!==bus.ctx || now>=voice.end)) stop();
    voice ??= start(bus,now);
    const {source,level,air,pan,echo} = voice;
    // Radial speed includes listener movement. Ignore a teleport, a pause
    // or a switch to a different crew instead of bending the pitch wildly.
    const speed = voice.car===unit.car && dt>0 && now-voice.last<.25 ? (d-voice.d)/dt : 0;
    const rate = Math.abs(speed)<80 ? SOUND_MS/(SOUND_MS+speed) : 1;
    source.playbackRate.setTargetAtTime(rate,now,.055);
    voice.car = unit.car;
    voice.d = d;
    voice.last = now;
    pan.pan.setTargetAtTime(panAt(unit.x,unit.z)*(1-.5*d/range),now,.035);
    air.frequency.setTargetAtTime(airCutoff(d,range),now,.055);
    echo.gain.setTargetAtTime(.12+wetFor(d,range),now,.08);
    level.gain.cancelScheduledValues(now);
    level.gain.setTargetAtTime(.22*distanceGain(d,18,range)**.82,now,.035);
    // A suspended game loop must neither keep sounding nor leave a running
    // oscillator in the background. Each update renews the stop deadline.
    level.gain.setTargetAtTime(0,now+.21,.06);
    voice.end = now+.75;
    source.stop(voice.end);
  }
  return {update,stop};
}
