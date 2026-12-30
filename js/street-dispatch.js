import { StreetRadio } from './police-radio/street.js';

// Count quiet seconds of play. A missed opportunity on an empty road is
// allowed to pass. Never make up time for cutscenes or a hidden page.
export class StreetDispatch {
  constructor({ traffic, ambulance, pursuit, multiplayer, random = Math.random, radio = new StreetRadio() }) {
    this.traffic = traffic;
    this.ambulance = ambulance;
    this.pursuit = pursuit;
    this.multiplayer = multiplayer;
    this.radio = radio;
    this.random = random;
    this.delay = 75 + 105 * random();
    this.attempts = 0;
  }

  get active() {
    return !!(this.radio.car || this.pursuit?.active || this.ambulance.ambientRunActive);
  }

  silence() {
    this.radio.stop();
    this.pursuit?.audio?.stop();
  }

  stop(immediate = false) {
    this.radio.stop();
    if (this.pursuit?.active) this.pursuit.clear(immediate);
    if (this.ambulance.ambientRunActive) this.ambulance.cancelAmbientRun();
    this.attempts = 0;
    this.delay = Math.max(this.delay, 60);
  }

  // Called before the traffic controllers consume targets for this step.
  update(dt, ears, settings, available, urgent) {
    const { traffic, ambulance, pursuit } = this;
    if (!available || !traffic.maxCars || urgent) {
      if (pursuit?.active || ambulance.ambientRunActive || this.attempts) this.stop();
      else if (this.radio.car) this.radio.stop();
      return;
    }

    const police = traffic.patrolP > 0;
    if (pursuit?.active) {
      if (police) pursuit.update(dt);
      else pursuit.clear();
    }
    if (police && settings.volume > 0 && settings.chatVoice !== false && pursuit?.phase !== 'talking') {
      this.radio.update(dt, ears, traffic, pursuit, ambulance);
    } else if (this.radio.car) this.radio.stop();

    // Radio is local to the listener. Changing a shared NPC's route or
    // placing an extra solid vehicle would require room-wide authority.
    if (this.multiplayer || pursuit?.active || ambulance.ambientRunActive) return;
    if ((this.delay -= dt) > 0) return;
    if (ambulance.units.some(u => u.onCall)) {
      this.delay = 45;
      this.attempts = 0;
      return;
    }
    if (!this.attempts && police && pursuit && this.random() < .36) this.attempts = 8;
    if (this.attempts) {
      // Wait briefly for a suitable civilian and approach route. Rolling
      // again every frame would turn a rare pursuit into a certainty.
      if (police && !pursuit.start() && --this.attempts) {
        this.delay = 4;
        return;
      }
      this.attempts = 0;
      if (!pursuit.active) {
        this.delay = 60 + this.random() * 60;
        return;
      }
    } else if (!ambulance.startAmbientRun(ears.x, ears.z)) {
      this.delay = 60 + this.random() * 60;
      return;
    }
    this.delay = 150 + 180 * this.random();
  }
}
