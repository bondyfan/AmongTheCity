// One order for the whole pursuit, including passengers, tanks and aircraft.
// Count observed movement in simulation time so a pause cannot skip a warning.
const STOP_FOOT = ['Policie! Zastavte se a dejte ruce na hlavu!', 'voice_police_stop'];
const STOP_CAR = ['Policie! Zastavte vozidlo a vypněte motor!', 'voice_police_stop_car'];
const FINAL = ['Poslední výzva! Zastavte, nebo budeme střílet!', 'voice_police_last_warning'];
const ORDER_TIME = 3.1;       // both initial recordings last about 2.6 s
const RESPONSE_TIME = 3.4;    // the final warning lasts about 2.9 s
const LOST_TIME = 2.5;
const REPEAT_TIME = 8;        // allow a nearby patrol to take over quietly
const STOP_TIME = 0.75;       // a real stop resets escalation, even mid-burst

export function fleeing(ctx) {
  return !ctx.down && !ctx.lying && (ctx.onFoot || !!ctx.pcar)
    && Number.isFinite(ctx.pspeed) && ctx.pspeed >= (ctx.pcar ? 1.5 : 1.2);
}

export class PoliceOrders {
  constructor(say) {
    this.say = say;
    this.reset();
  }

  reset() {
    this.order = null;
    this.warning = false;
    this.moving = this.still = this.lost = this.voiceLeft = this.repeatLeft = 0;
  }

  update(dt, ctx, contact) {
    if (!ctx.tier || ctx.down || (!ctx.onFoot && !ctx.pcar)) {
      this.reset();
      return false;
    }
    this.voiceLeft = Math.max(0, this.voiceLeft - dt);
    this.repeatLeft = Math.max(0, this.repeatLeft - dt);
    const moving = ctx.tier.lethal && fleeing(ctx);
    if (!moving) {
      // Cease fire on the first stationary frame. A stumble or a brief speed
      // dip pauses the clock without replaying the loudspeaker every time.
      this.still += dt;
      if (!ctx.tier.lethal || ctx.lying || this.still >= STOP_TIME) {
        this.moving = 0;
        this.warning = false;
      }
    } else this.still = 0;
    if (!contact) {
      this.lost += dt;
      if (this.lost >= LOST_TIME) {
        // Always revoke clearance. Keep a recently heard opening command
        // across a short gap between two patrols or helicopter passes.
        if (!this.repeatLeft) this.order = null;
        this.moving = 0;
        this.warning = false;
      }
      return false;
    }
    this.lost = 0;
    const order = ctx.pcar ? STOP_CAR : STOP_FOOT;
    if (this.order !== order) {
      // Changing seats must not inherit permission to fire at a new target.
      this.warning = false;
      this.moving = 0;
      if (this.voiceLeft <= 0 && !ctx.lying) {
        this.order = order;
        this.voiceLeft = ORDER_TIME;
        this.repeatLeft = REPEAT_TIME;
        this.say?.(...order);
      }
      return false;
    }
    if (!moving) return false;
    this.moving += dt;
    if (!this.warning && this.moving >= ORDER_TIME && this.voiceLeft <= 0) {
      this.moving = 0;
      this.warning = true;
      this.voiceLeft = RESPONSE_TIME;
      this.say?.(...FINAL);
      return false;
    }
    return this.warning && this.moving >= RESPONSE_TIME;
  }
}
