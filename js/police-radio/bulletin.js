import { theftDescription } from './phrases.js';

// Pick a follow-up when the frequency actually opens. An idling ambulance
// or a star threshold alone is never evidence that help is on its way.
const conditions = ['dead','critical','hurt'];
const reply = (radio, name) => radio.variant(name + 'Reply').endsWith('1') ? name + 'Ack' : name + 'Other';
const single = name => [[name, 0]];

export class Bulletin {
  constructor() {
    this.total = this.critical = this.dead = this.revived = 0;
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

  // With sight, combine the theft and the confirmed plate in one turn.
  // Without sight, only the original service vehicle may be named.
  theft(r, now, car) {
    const notice = r?.stolen;
    if (!notice || now - notice.at >= 25 || (car && !notice.target.has(car))) return;
    r.stolen = null;
    return theftDescription(notice.vehicle);
  }

  incident(r, now, radio) {
    if (!r || now < this.next) return;
    if (r.gathering(now)) return;
    // Let new injuries through first. Keep a pending theft for the next turn.
    const parts = r.total === this.total ? this.theft(r, now) ?? [] : [];
    const say = key => parts.push([key,parts.length ? 180 : 0]);
    const why = r.reason;
    // After four seconds of continuous reports, speak about the incident
    // without chasing a rolling subtotal. Never infer deaths from impacts.
    const changing = now - r.changed < 1.65;
    if (r.total > 4 || (changing && r.total > 1)) this.group = true;
    const broadImpact = this.group && r.impacts > 1 && (changing || r.hurt !== r.total);
    if (broadImpact && !this.sent.has('hurtGroup')) {
      say('impactGroup');
      this.sent.add('impact');
      this.sent.add('hurtGroup');
    } else if (why && r.reasonAt > this.reasonAt && now - r.reasonAt < 25 && !this.sent.has(why)) {
      say(why);
      this.reasonAt = r.reasonAt;
      this.sent.add(why);
    }
    if (this.revived !== r.revived) {
      if (!this.revived) say('revived');
      this.revived = r.revived;
    }
    // Report increases only. A handover, CPR or confirmation can reduce a
    // subtotal and put it back again without a single new casualty.
    for (const k of conditions) {
      if (!r[k] || (k === 'hurt' ? r.total <= this.total : r[k] <= this[k])) continue;
      const key = k + (this.group ? 'Group' : r[k]);
      if (this.sent.has(key) || (this.group && r[k] === 1)) continue;
      say(key);
      this.sent.add(key);
    }
    this.total = r.total;
    this.critical = Math.max(this.critical,r.critical);
    this.dead = Math.max(this.dead,r.dead);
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
