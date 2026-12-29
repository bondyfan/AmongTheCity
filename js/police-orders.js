// One order across the whole pursuit. All clocks stop on pause.
const STOP_FOOT = ['Policie! Zastavte se a dejte ruce na hlavu!', 'voice_police_stop', 3.1];
const STOP_CAR = ['Policie! Zastavte vozidlo a vypněte motor!', 'voice_police_stop_car', 3.1];
const WARNING = ['Zastavte, nebo budeme střílet!', 'voice_police_last_warning', 2.95];
const DRIVER_STOP = ['Policie! Zastavte vozidlo!', 'voice_police_driver_stop', 2.1];
const DRIVER_WARNING = ['Zastavte vozidlo, jinak budeme střílet!', 'voice_police_driver_warning', 2.75];
const RESPONSE_TIME = 3.1; // after the full final warning
const LOST_TIME = 2.5;
const SHOT_HOLD = 1.5;

export function validTarget(ctx) {
  return !ctx.down && !ctx.lying && (ctx.onFoot || !!ctx.pcar);
}

export function fleeing(ctx) {
  return validTarget(ctx) && Number.isFinite(ctx.pspeed) && ctx.pspeed >= (ctx.pcar ? 1.5 : 1.2);
}

export class PoliceOrders {
  constructor(say) {
    this.say = say;
    this.reset();
  }

  reset() {
    this.cancel?.();
    this.cancel = this.order = null;
    this.voiceLeft = this.lost = this.shotLeft = 0;
    this.still = this.moving = this.wait = this.braking = 0;
    this.speed = 0;
    this.stopped = false;
  }

  // An actual shot counts as resisting even if the shooter stands still.
  fired() { this.shotLeft = SHOT_HOLD; }

  // Reserve the short breath between a moving driver's two commands.
  get pendingWarning() {
    return this.order === DRIVER_STOP && this.wait > 0 && this.moving > 0;
  }

  issue(order) {
    // Re-evaluate the requested order as the last syllable finishes.
    // A real reset still silences both the voice and the wall reflections.
    if (this.voiceLeft > .12) return false;
    this.cancel?.(true);
    this.order = order;
    this.voiceLeft = order[2];
    this.wait = this.voiceLeft + (order === WARNING || order === DRIVER_WARNING ? RESPONSE_TIME : .7);
    this.braking = 0;
    this.released = false;
    const cancel = this.say?.(order[0], order[1]);
    this.cancel = typeof cancel === 'function' ? cancel : null;
    return false;
  }

  update(dt, ctx, contact) {
    const stars = ctx.tier?.stars ?? 0;
    ctx.shooting = false;
    if (!stars || !validTarget(ctx) || stars >= 4) {
      this.reset();
      return stars >= 4 && validTarget(ctx) && contact;
    }
    this.shotLeft = Math.max(0, this.shotLeft - dt);
    ctx.shooting = this.shotLeft > 0;
    if (!contact) {
      this.lost += dt;
      if (this.lost >= LOST_TIME) this.reset();
      return false;
    }
    this.lost = 0;
    this.voiceLeft = Math.max(0, this.voiceLeft - dt);
    this.wait = Math.max(0, this.wait - dt);
    const car = ctx.pcar;
    const slowing = car && (car._serviceBrake > 0 || car._hbPrev || this.speed - ctx.pspeed > 1.5 * dt);
    this.speed = ctx.pspeed;
    const rolling = fleeing(ctx);
    this.moving = rolling ? this.moving + dt : 0;
    this.still = rolling || ctx.shooting ? 0 : this.still + dt;
    if (stars === 1) {
      const stop = car ? STOP_CAR : STOP_FOOT;
      return this.order === stop ? false : this.issue(stop);
    }
    if (!car) {
      if (this.order !== WARNING) return this.issue(WARNING);
      return !this.wait && (rolling || ctx.shooting);
    }

    // A stop already heard at one star counts. Two and three share the
    // same clock, including when a witness calls in mid-sentence.
    if (this.order !== DRIVER_STOP && this.order !== STOP_CAR && this.order !== DRIVER_WARNING) {
      this.stopped = false;
      return this.issue(DRIVER_STOP);
    }
    if (this.still >= .75) this.stopped = true;
    if (this.wait || (!ctx.shooting && this.moving < .6)) return false;
    // A bump cannot restart the chase. Leaving a surrender earns another
    // final warning, without starting the entire exchange from scratch.
    if (this.order !== DRIVER_WARNING || (this.stopped && !ctx.shooting)) {
      this.stopped = false;
      return this.issue(DRIVER_WARNING);
    }
    if (!this.released && !ctx.shooting && slowing && this.braking < 4) {
      this.braking += dt;
      return false;
    }
    this.released = true;
    return true;
  }
}
