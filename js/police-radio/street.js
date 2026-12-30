import { audioGraph, cachedSound, gainAt, panAt, warmSounds } from '../audio.js';
import { crewPresent } from '../police-presence.js';
import { transmitRecording } from './transmitter.js';

// Short dry turns cut at the matching offsets in clips.js. A passing patrol
// should never have to load and decode the entire 257 s pursuit recording.
const patrol = ['ack2', 'alertOther', 'specialOther', 'check2', 'ack1'];
const chase = ['run2', 'track1'];
const rescue = ['aid2', 'helpAck'];
const radius = 36;
const working = car => car.mesh?.visible !== false && crewPresent(car, car.ai ?? car.pursuit);

function distance2(car, ears) {
  return (car.x - ears.x) ** 2 + (car.z - ears.z) ** 2;
}

// Route the radio speaker, key and squelch together through the street,
// including the listener's building and closed car windows.
function play(car, recording) {
  const graph = audioGraph();
  if (!graph) return null;
  const { ctx, exterior } = graph;
  const speaker = ctx.createGain(), pan = ctx.createStereoPanner();
  speaker.gain.value = 0;
  speaker.connect(pan).connect(exterior);
  let done = false;
  function release() {
    done = true;
    speaker.disconnect();
    pan.disconnect();
  }
  const tx = transmitRecording({ ctx, dry: speaker }, recording, release);
  return {
    get done() { return done; },
    update() {
      const now = ctx.currentTime;
      pan.pan.setTargetAtTime(panAt(car.x, car.z), now, .03);
      speaker.gain.setTargetAtTime(gainAt(.3, car.x, car.z, radius), now, .035);
    },
    stop() {
      if (done) return;
      tx.stop();
      release();
    },
  };
}

// One short transmission per encounter. Keep the same source through a pass
// even if a different car becomes closer halfway through the sentence.
export class StreetRadio {
  constructor(random = Math.random, sound = { play, warmSounds, cachedSound }) {
    this.random = random;
    this.sound = sound;
    this.cooldown = this.poll = 0;
  }

  stop() {
    this.voice?.stop();
    this.car = this.voice = this.line = null;
  }

  update(dt, ears, traffic, pursuit, ambulance) {
    this.cooldown -= dt;
    const unit = pursuit?.patrol;
    const chasing = unit && pursuit.phase === 'chasing' && working(unit) && distance2(unit, ears) < 60 ** 2;
    if (this.car) {
      const car = this.car;
      if ((car !== unit && !traffic.patrols.has(car)) || !working(car) ||
          distance2(car, ears) > 65 ** 2 || (car === unit && pursuit.phase !== 'chasing') ||
          (chasing && car !== unit && !this.voice)) {
        this.stop();
      } else if (this.voice) {
        if (this.voice.done) this.voice = null;
        else this.voice.update();
        return;
      } else if (!this.line) return;
    }

    if ((this.poll -= dt) > 0) return;
    this.poll = .12;
    if (!chasing && this.cooldown > 0) return;
    const car = chasing ? unit : traffic.nearestPatrol(ears.x, ears.z, 60, working);
    if (!car || (car === unit && !chasing)) return;
    if (car !== this.car) {
      this.car = car;
      const lines = chasing ? chase : ambulance.ambientRunActive ? rescue : patrol;
      let index = Math.floor(this.random() * lines.length);
      if (lines[index] === this.last) index = (index + 1) % lines.length;
      this.line = lines[index];
      this.sound.warmSounds(['patrol/' + this.line], true);
    }
    if (distance2(this.car, ears) > 30 ** 2) return;
    const recording = this.sound.cachedSound('patrol/' + this.line);
    if (!recording) return;
    this.voice = this.sound.play(this.car, recording);
    if (!this.voice) return;
    this.voice.update();
    this.last = this.line;
    this.line = null;
    this.cooldown = 22 + 24 * this.random();
  }
}
