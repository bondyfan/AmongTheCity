// The receiver feeds two door speakers. Listen at the wheel, through the
// shell from the chase camera, or from the player's actual position on foot.
export const RANGE = 30;

export function placement(car, driving, inside, listener, dir, door) {
  if (driving && inside) return { cabin: 1, outside: 0, cutoff: 2500, pan: 0 };
  const x = car.x - listener.x, z = car.z - listener.z;
  const distance = Math.hypot(x, z, (car.y ?? 0) - (listener.y ?? car.y ?? 0));
  const pan = (z * dir.x - x * dir.z) / Math.max(1, distance * Math.hypot(dir.x, dir.z));
  // Keep the music intelligible at the normal chase distance. Walking away
  // has no such floor. The open door briefly lets the treble out.
  const rolloff = Math.max(0, 1 - distance / RANGE) / (1 + distance * .25);
  return {
    cabin: 0,
    outside: driving ? .48 / (1 + .055 * Math.max(0, distance - 5)) : (.43 + .40 * door) * rolloff,
    cutoff: driving ? 2550 : 1250 + 4200 * door,
    pan: pan * (driving ? .38 : .78),
  };
}

export function speakers({ ctx, dry }, media, rightHandDrive, trim) {
  const nodes = [];
  function track(node) {
    nodes.push(node);
    return node;
  }
  function gain(value) {
    const n = track(ctx.createGain());
    n.gain.value = value;
    return n;
  }
  function filter(type, hz, db = 0) {
    const n = track(ctx.createBiquadFilter());
    n.type = type;
    n.frequency.value = hz;
    n.Q.value = .75;
    n.gain.value = db;
    return n;
  }
  function delay(seconds) {
    const n = track(ctx.createDelay(.04));
    n.delayTime.value = seconds;
    return n;
  }
  const input = track(media.output ?? ctx.createMediaElementSource(media));
  // Sample the signal before any user volume or distance loss. A station
  // can keep the MP3 clock running through dead air.
  const meter = track(ctx.createAnalyser());
  meter.fftSize = 512;
  const samples = new Float32Array(meter.fftSize);
  input.connect(meter);
  const eq = filter('peaking', 2600, 1.5);
  // Cut sub-bass and make room for the engine in the low mids. Keep speech clear.
  input.connect(filter('highpass', 62)).connect(filter('peaking', 280, -2)).connect(eq);
  const split = track(ctx.createChannelSplitter(2));
  eq.connect(split);
  const cabin = gain(0), outside = gain(0), volume = gain(0);
  for (let i = 0; i < 2; i++) {
    const far = i !== Number(rightHandDrive);
    const speaker = track(ctx.createStereoPanner());
    speaker.pan.value = i ? .72 : -.72;
    const direct = delay(far ? .0039 : .0024);
    split.connect(direct, i);
    direct.connect(gain(far ? .77 : .83)).connect(speaker).connect(cabin);
    // Opposite window and roof, short and darker than the direct sound.
    const reflection = track(ctx.createStereoPanner());
    reflection.pan.value = i ? -.44 : .44;
    direct.connect(delay(i ? .013 : .008)).connect(filter('lowpass', 4300))
      .connect(gain(.14)).connect(reflection).connect(cabin);
  }
  const shell = filter('lowpass', 1250), bearing = track(ctx.createStereoPanner());
  shell.channelCount = 1;
  shell.channelCountMode = 'explicit';
  eq.connect(shell).connect(bearing).connect(outside);
  cabin.connect(volume);
  outside.connect(volume);
  volume.connect(dry); // global slider once, no second pass through the world's glass filter

  let previous;
  return {
    input,
    hasSignal() {
      meter.getFloatTimeDomainData(samples);
      return samples.some(v => Math.abs(v) > .001);
    },
    place(next) {
      const t = ctx.currentTime;
      if (previous?.cabin !== next.cabin) cabin.gain.setTargetAtTime(next.cabin, t, .055);
      if (previous?.outside !== next.outside) outside.gain.setTargetAtTime(next.outside, t, .055);
      if (previous?.cutoff !== next.cutoff) shell.frequency.setTargetAtTime(next.cutoff, t, .065);
      if (previous?.pan !== next.pan) bearing.pan.setTargetAtTime(next.pan, t, .045);
      previous = next;
    },
    level(fraction) {
      volume.gain.setTargetAtTime(trim * fraction, ctx.currentTime, fraction ? .045 : .015);
    },
    dispose() {
      for (const n of nodes) n.disconnect();
    },
  };
}
