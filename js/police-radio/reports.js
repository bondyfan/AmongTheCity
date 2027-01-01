// The wanted meter caps victims and combines simultaneous incidents. Keep
// separate totals for dispatch, without retaining people or storing positions.
const cause = new Map([
  ['srazeni','impact'], ['strelba','shooting'], ['postreleni','shot'],
  ['prepadeni','robbery'], ['kradez','theft'], ['rvacka','assault'],
  ['napadeni_policisty','police'], ['zabiti_policisty','police'],
  ['napadeni_zachranare','medic'], ['zabiti_zachranare','medic'],
  ['rychlost','speeding'], ['cervena','light'], ['ujeti','escape'],
  ['naraz','ramming'], ['ohrozeni','danger'],
]);

export class RadioReports {
  constructor() { this.clear(); }

  clear() {
    this.people = new WeakMap();
    this.struck = new WeakSet();
    this.impacts = 0;
    this.hurt = this.critical = this.dead = this.revived = 0;
    this.reason = null;
    this.reasonAt = this.changed = this.first = -Infinity;
    this.medical = null;
    this.stolen = null;
  }

  gathering(now) {
    return now - this.changed < 1.65 && now - this.first < 4;
  }

  get total() { return this.hurt + this.critical + this.dead; }

  reportTheft(vehicle, target, now) {
    // Replace the generic theft line even if injuries postpone this notice.
    // A carjacking still needs the separate report about the driver.
    if (this.reason === 'theft') this.reason = null;
    this.stolen = { vehicle, target, at:now };
  }

  updatePerson(who, state, now) {
    const prior = this.people.get(who);
    if (prior === state) return;
    if (prior) this[prior]--;
    this.people.set(who, state);
    this[state]++;
    if (now - this.changed > 2) this.first = now;
    this.changed = now;
  }

  report(key, now, who, collision) {
    const why = collision ? 'impact' : cause.get(key);
    if (who && why === 'impact' && !this.struck.has(who)) {
      this.struck.add(who);
      this.impacts++;
    }
    if (why && (who || now - this.changed > 2)) {
      this.reason = why;
      this.reasonAt = now;
    }
    if (!who) return;
    // A fatal collision is provisional until the CPR outcome. An ordinary
    // knockdown is never, on its own, evidence that somebody died.
    const fatal = key.startsWith('zabiti');
    if (!this.people.has(who) || fatal) {
      this.updatePerson(who, fatal ? (collision ? 'critical' : 'dead') : 'hurt', now);
    }
  }

  // At most eight calls. A reported fatal impact can still be reversed
  // during CPR. Do not count the ambulance, a bystander or a second call.
  checkRescue(jobs, now) {
    this.medical = null;
    if (!jobs) return;
    for (const job of jobs) {
      const who = job.reportIdentity ?? job.p.casualty ?? job.p;
      const prior = this.people.get(who);
      if (!prior) continue;
      if (job.confirmed) this.updatePerson(who, 'dead', now);
      else if (job.cpr?.revived && !job.p.dead) {
        if (prior !== 'hurt') this.revived++;
        this.updatePerson(who, 'hurt', now);
      } else if (job.p.dead) this.updatePerson(who, 'critical', now);
      const u = job.unit;
      if (job.loaded || job.confirmed || u?.job !== job || u.funeral || !u.onCall || u.playerAid) continue;
      if (u.mode === 2 || u.mode === 3) this.medical = 'aid';
      else if (u.mode === 4) this.medical ??= 'arrival';
    }
  }
}
