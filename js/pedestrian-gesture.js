// A brief shoulder turn, with the nearer forearm folding across the chest.
// The walking driver and the retargeted bodies both use +x for the right arm.
const smooth = t => t <= 0 ? 0 : t >= 1 ? 1 : t*t*(3-2*t);

export class PassingGesture {
  constructor() {
    this.saved = [];
    this.count = 0;
    this.force = 0;
    this.age = Infinity;
  }

  // Standing pedestrians may keep the same pose for many frames. Remove
  // only our own edits before the next gait, seat, weapon or fall takes over.
  restore() {
    while (this.count) {
      const edit = this.saved[--this.count];
      const {r, axis, from, to} = edit;
      if (r[axis] === to) r[axis] = from;
      edit.r = null;
    }
  }

  set(joint, axis, to, w) {
    if (!joint) return;
    const r = joint.rotation, from = r[axis];
    r[axis] += (to - from) * w;
    const edit = this.saved[this.count++] ??= {};
    edit.r = r; edit.axis = axis; edit.from = from; edit.to = r[axis];
  }

  start(side, force) {
    if (this.age < .22 && this.force >= force) return;
    // Continue a turn that started just before shoulders met.
    const underway = this.age < .22 && this.side === side;
    this.side = side;
    this.force = force;
    this.age = underway ? Math.min(this.age,.12) : 0;
  }

  get active() { return this.age < .46 + .32 * this.force; }

  apply(body, dt, walker) {
    this.age += dt;
    const j = body?.parts;
    const strength = this.force;
    const end = .46 + .32 * strength;
    if (!j || this.age >= end || body.state?.actOn) return;
    const side = this.side;
    const up = smooth(this.age / (walker ? .135 : .105));
    const w = up * smooth((end-this.age) / (end-.19)) * (strength ? 1 : .55);
    const turn = (.22 + .26 * strength) * (body.hold?.L && body.hold?.R ? .35 : 1);
    // Draw the near shoulder back. Keep the gaze on the person passing.
    this.set(j.chest, 'y', -side * turn, w);
    this.set(j.chest, 'z', side * .24, turn*w);
    this.set(j.torso, 'x', walker ? .18 : -.12, w * strength);
    this.set(j.head, 'y', side * (walker ? .66 : .39), w);
    for (const sd of ['L','R']) {
      if (body.hold?.[sd] || (sd === 'R' && body.arch?.key === 'm90')) continue;
      const sign = sd === 'R' ? 1 : -1;
      const near = side === sign;
      // The second hand arrives lower and a little later, leaving room
      // between the wrists instead of meeting at the same point.
      const k = w * (near ? .81 + .19 * strength : (.48 + .45 * strength) * smooth(this.age/.16));
      const arm = j['arm'+sd];
      this.set(arm, 'x', near ? .87 : .54, k);
      this.set(arm, 'y', sign * (near ? 1.16 : 1.04), k);
      this.set(arm, 'z', -sign * .14, k);
      this.set(j['elbow'+sd], 'x', near ? 1.87 : 1.64, k);
    }
  }
}
