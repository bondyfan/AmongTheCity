// Pick a follow-up when the frequency actually opens. An idling ambulance
// or a star threshold alone is never evidence that help is on its way.
function count(parts, kind, n) {
  const gap = parts.length ? 180 : 0;
  if (n <= 4) parts.push([kind + n, gap]);
  else if (n > 12) parts.push([kind + 'Many', gap]);
  else parts.push([kind + 'N', gap], [(n < 10 ? 'final' : 'extra') + n, 135]);
}

const conditions = ['dead','critical','hurt'];
const reply = (radio, name) => radio.variant(name + 'Reply').endsWith('1') ? name + 'Ack' : name + 'Other';
const single = name => [[name, 0]];

export class Bulletin {
  constructor() {
    this.hurt = this.critical = this.dead = this.revived = 0;
    this.sent = new Set();
    this.reasonAt = this.next = this.stopAt = -Infinity;
  }

  observe(reports, ctx, now) {
    reports?.checkRescue(ctx.ambulance?.calls?.jobs, now);
    const stopping = ctx.car && Math.abs(ctx.car.speed) < 1.5 && ctx.police?.sees &&
      ctx.police.officers?.out?.some(r => r.state === 'seize' && r.sees && !r.unit?.release);
    if (!stopping) this.stopping = false;
    else if (!this.stopping) {
      this.stopping = true;
      this.since = now;
    }
  }

  incident(r, now, radio) {
    if (!r || now < this.next) return;
    const changed = conditions.some(k => this[k] !== r[k]) || this.revived !== r.revived;
    if (changed && r.gathering(now)) return;
    const parts = [];
    const why = r.reason;
    if (why && r.reasonAt > this.reasonAt && now - r.reasonAt < 25 && !this.sent.has(why)) {
      parts.push([why,0]);
      this.reasonAt = r.reasonAt;
      this.sent.add(why);
    }
    if (this.revived !== r.revived) {
      parts.push(['revived', parts.length ? 180 : 0]);
      this.revived = r.revived;
      if (r.hurt === 1 && !r.dead && !r.critical) this.hurt = 1;
    }
    for (const k of conditions) {
      if (r[k] === this[k]) continue;
      if (r[k]) count(parts, k, r[k]);
      this[k] = r[k];
      if (parts.length >= 3) break;
    }
    if (r.medical && !this.sent.has(r.medical) && parts.length < 3) {
      this.sent.add(r.medical);
      if (r.medical === 'arrival') {
        // Patrol voice on a separate transmission.
        if (!parts.length) return single('arrival');
        this.answer = 'arrival';
      } else {
        parts.push([radio.variant('aid'),parts.length ? 175 : 0]);
        this.answer = reply(radio,'help');
      }
    }
    if (!parts.length) return;
    this.next = now + 6;
    if (!this.answer && radio.phase === 'contact' && !radio.queue.includes('ack')) {
      this.answer = reply(radio,'alert');
    }
    return parts;
  }

  take(radio, reports, ctx, now) {
    if (this.stopping && now - this.since > .45 && now > this.stopAt) {
      // Don't start a sentence if the cuffs are already going on.
      if (ctx.police.officers.out.some(r => r.cuffT > 0)) return;
      this.stopAt = now + 22;
      this.answer = null;
      return single(reply(radio,'stop'));
    }
    if (this.stopping) return;
    const police = ctx.police;
    const air = police?.air?.units?.some(u => !u.away && (u.kind === 'gunship' || u.kind === 'transport'));
    if (this.answer) {
      const answer = this.answer;
      this.answer = null;
      if (answer === 'air') {
        if (air) return single(police.air.sees ? (radio.variant('airView') === 'airView1' ? 'airEye' : 'airOther') : 'airAck');
      } else if (answer !== 'arrival' || reports?.medical === 'arrival') return single(answer);
    }
    // Keep identification ahead of routine traffic details. Injuries
    // and responding medics get priority over a long licence plate.
    if (radio.queue[0] === 'alert' && !Number.isFinite(reports?.changed)) return;
    const parts = this.incident(reports, now, radio);
    if (parts) return parts;
    if (now < this.next || !police) return;
    const deployed = kind => police.units?.some(u => u.kind === kind && u.car && !u.dead && !u.release && !u.car.driver?.dead);
    let unit;
    if (air && !this.sent.has('air')) unit = 'air';
    else if (!this.sent.has('army') && (deployed('army') || deployed('tank'))) unit = 'army';
    else if (!this.sent.has('special') && deployed('tactical')) unit = 'special';
    if (!unit) return;
    this.sent.add(unit);
    this.next = now + 9;
    this.answer = unit === 'air' ? 'air' : reply(radio,'special');
    return single(radio.variant(unit));
  }
}
