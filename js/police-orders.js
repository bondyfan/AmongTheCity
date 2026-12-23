// One order across the whole pursuit. The simulation clock stops on pause.
const STOP_FOOT = ['Policie! Zastavte se a dejte ruce na hlavu!', 'voice_police_stop'];
const STOP_CAR = ['Policie! Zastavte vozidlo a vypněte motor!', 'voice_police_stop_car'];
const WARNING = ['Zastavte, nebo budeme střílet!', 'voice_police_last_warning'];
const RESPONSE_TIME = 3.4; // includes the 2.9 s recording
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
    this.cancel = null;
    this.order = null;
    this.voiceLeft = this.lost = this.shotLeft = 0;
  }

  // An actual shot counts as resisting even if the shooter stands still.
  // Just aiming or holding an empty weapon does not.
  fired() { this.shotLeft = SHOT_HOLD; }

  update(dt, ctx, contact) {
    const stars = ctx.tier?.stars ?? 0;
    ctx.shooting = false;
    if (!stars || !validTarget(ctx) || stars >= 3) {
      this.reset();
      return stars >= 3 && validTarget(ctx) && contact;
    }
    this.shotLeft = Math.max(0, this.shotLeft - dt);
    ctx.shooting = this.shotLeft > 0;
    const order = stars === 2 ? WARNING : ctx.pcar ? STOP_CAR : STOP_FOOT;
    if (this.order && order !== this.order) {
      this.cancel?.();
      this.order = this.cancel = null;
      this.voiceLeft = 0;
    }
    if (!contact) {
      this.lost += dt;
      if (this.lost >= LOST_TIME) this.reset();
      return false;
    }
    this.lost = 0;
    if (!this.order) {
      this.order = order;
      this.voiceLeft = stars === 2 ? RESPONSE_TIME : 3.1;
      const cancel = this.say?.(...order);
      if (typeof cancel === 'function') this.cancel = cancel;
      return false;
    }
    this.voiceLeft = Math.max(0, this.voiceLeft - dt);
    return stars === 2 && !this.voiceLeft && (fleeing(ctx) || ctx.shooting);
  }
}
