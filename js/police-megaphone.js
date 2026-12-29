// The roof speaker projects into the street. Its reflections pass through
// the same car cabin and master volume as the direct sound.
const reflections = [
  // seconds, relative level, stereo position
  [.047, .28, -.36], [.113, .38, .52], [.193, .25, -.59],
  [.287, .16, .25], [.414, .09, -.2],
];
const horn = Float32Array.from({length: 1025}, (_, i) => Math.tanh(4.6 * (i / 512 - 1)));

export class PoliceMegaphone {
  voices = new Set();

  play({ctx, master}, buffer, volume) {
    const nodes = [];
    function keep(node) {
      nodes.push(node);
      return node;
    }
    function filter(type, hz, q, gain = 0) {
      const f = keep(ctx.createBiquadFilter());
      f.type = type;
      f.frequency.value = hz;
      f.Q.value = q;
      f.gain.value = gain;
      return f;
    }
    const source = keep(ctx.createBufferSource());
    const drive = keep(ctx.createWaveShaper());
    drive.curve = horn;
    drive.oversample = '2x';
    const output = keep(ctx.createGain());
    output.gain.value = volume * .41;
    output.connect(master);
    const cone = filter('lowpass', 3520, 1);
    source.buffer = buffer;
    source.connect(filter('highpass', 340, 0))
      .connect(filter('peaking', 1250, 1.8, 6))
      .connect(drive).connect(cone).connect(output);

    // Separate finite wall returns, no accumulating feedback loop.
    const wall = filter('lowpass', 2050, -3);
    cone.connect(wall);
    for (const [seconds, level, pan] of reflections) {
      const delay = keep(ctx.createDelay(.5));
      const gain = keep(ctx.createGain());
      const stereo = keep(ctx.createStereoPanner());
      delay.delayTime.value = seconds;
      gain.gain.value = level;
      stereo.pan.value = pan;
      wall.connect(delay).connect(gain).connect(stereo).connect(output);
    }

    // Keep the delayed sound after the recording ends. Use the audio clock
    // even if the game drops frames or the audio context is suspended.
    const tail = keep(ctx.createConstantSource());
    tail.offset.value = 0;
    tail.connect(output);
    const start = ctx.currentTime + .008;
    const release = () => {
      if (!this.voices.delete(stop)) return;
      tail.onended = null;
      for (const node of nodes) node.disconnect();
    };
    const stop = () => {
      if (!this.voices.has(stop)) return;
      release();
      source.stop();
      tail.stop();
    };
    this.voices.add(stop);
    tail.onended = release;
    tail.start(start);
    tail.stop(start + buffer.duration + reflections.at(-1)[0] + .04);
    source.start(start);
    return stop;
  }

  stop() {
    for (const stop of this.voices) stop();
  }
}
