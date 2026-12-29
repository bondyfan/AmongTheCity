import { Bulletin } from './bulletin.js';
import { description } from './phrases.js';

const followUp = new Set(['alert','ack','track','check','report']);

// Poll the game's latched sight and search clock. A witness can start a
// search but cannot identify a car the player has since changed into.
export class PoliceRadio {
  constructor(channel, island = false, random = Math.random) {
    this.channel = channel;
    this.island = island;
    this.random = random;
    this.last = new Map();
    this.queue = [];
    this.clearCase();
  }

  variant(name) {
    const n = this.last.has(name) ? 3 - this.last.get(name) : this.random() < .5 ? 1 : 2;
    this.last.set(name, n);
    return name + n;
  }

  clearCase() {
    this.active = false;
    this.queue.length = 0;
    this.bulletin = this.phase = this.known = this.described = null;
    this.reading = this.running = this.spoke = this.hadContact = this.wasDriving = false;
    this.time = this.next = this.poll = this.checkAt = this.lostAt = this.foundAt = this.runAt = 0;
  }

  stop() {
    if (!this.active && !this.phase) return;
    if (this.active) this.channel.release();
    this.clearCase();
  }

  // Death and custody end the case immediately, even when the stars must
  // survive until the hospital bill. Ordinary loss of contact still airs 'end'.
  reset(reports, detained = false) {
    this.stop();
    this.last.clear();
    reports?.clear();
    if (detained) this.phase = 'detained';
  }

  replace(now, ...lines) {
    // Supersede only reports that have not aired. The previous speaker
    // still owns the frequency until the last syllable of the current turn.
    if (this.bulletin) this.bulletin.answer = null;
    this.reading = false;
    this.queue = lines;
    this.next = now + .25;
  }

  begin(now) {
    this.clearCase();
    this.active = true;
    this.phase = 'report';
    this.bulletin = new Bulletin();
    this.checkAt = now + 17;
    this.replace(now, 'report', 'ack');
    this.next = now + .65;
  }

  observe(now, car, onFoot) {
    const target = car ? car.mesh?.id ?? car.mesh?.userData?.registration ?? car.kind : onFoot ? 'foot' : 'other';
    const changed = target !== this.known;
    if (this.phase !== 'contact' || changed) {
      const returning = this.phase === 'lost';
      this.replace(now);
      if (returning && now >= this.foundAt) {
        this.queue.push('found');
        this.foundAt = now + 10;
      }
      if (car && (changed || this.described !== target)) {
        if (!this.hadContact) this.queue.push('contact');
        this.queue.push(this.hadContact ? 'update' : 'alert', 'ack');
      } else if (onFoot && changed) {
        if (this.wasDriving && !returning) this.queue.push('out1');
        else this.queue.push('foot', 'onFoot');
      } else if (!this.hadContact) this.queue.push('seen');
      this.phase = 'contact';
      this.hadContact = true;
      this.known = target;
      if (changed) this.described = null;
      this.wasDriving = !!car;
      // Reacquiring the same driver continues the pursuit. Leave room for
      // identification and the reply before a periodic progress report.
      if (changed) this.running = false;
      this.runAt = returning && !changed ? now + 20 : now;
    }
    if (!this.queue.length && car && Math.abs(car.speed) >= 3 && now >= this.runAt) {
      this.queue.push(this.running ? 'track' : 'run');
    }
  }

  update(wanted, ctx, enabled, detained = false) {
    const spikes = ctx.police?.spikes;
    if (spikes) spikes.audible = enabled;
    if (detained) {
      if (this.phase !== 'detained') this.reset(wanted.radioReports, true);
      return;
    }
    const wantedNow = wanted.stars() > 0;
    if (!wantedNow && !this.active) return;
    if (!enabled) return this.stop();
    const now = wanted.time();
    if (this.active && now < this.time) this.stop();
    if (wantedNow && (!this.active || this.phase === 'end')) this.begin(now);
    this.time = now;

    if (!wantedNow && this.phase !== 'end') {
      if (!this.spoke) return this.stop();
      this.phase = 'end';
      this.replace(now, 'end');
    }
    if (this.phase === 'end' && !this.queue.length && !this.channel.busy()) return this.stop();
    if (now < this.poll) return;
    this.poll = now + .15;
    const {police, car, onFoot} = ctx;
    if (this.reading && !this.channel.busy(true)) this.reading = false;
    const visible = wantedNow && wanted.seen() && police?.sees;
    const searching = wanted.searching();
    if (visible) this.observe(now, car, onFoot);
    else if (this.phase === 'contact' && !wanted.seen()) {
      this.phase = 'lost';
      this.replace(now);
      if (now >= this.lostAt) {
        this.queue.push('lost', 'coords');
        this.lostAt = now + 11;
      }
      this.checkAt = now + 17;
    }
    if (searching && now >= this.checkAt && wanted.searchLeft() > 9 && !this.queue.length &&
        police?.units?.length) {
      this.queue.push('check', 'seek');
      this.checkAt = now + 25;
    }

    if (wantedNow) this.bulletin.observe(wanted.radioReports, ctx, now);
    if (!this.channel.ready()) return;
    // A close officer's stop order has priority over background radio.
    const order = police?.orders?.voiceLeft > 0;
    this.channel.duck(order);
    if (order || police?.orders?.pendingWarning || this.channel.busy(true) || now < this.next) return;
    if (this.phase === 'contact' && !visible) return;
    // Neither decoding nor an earlier sighting reserves a site. Commit both
    // halves together when this poll has a clear frequency and a live target.
    if (visible && spikes?.due && !this.bulletin.stopping) {
      const voice = this.channel.spikeVoice();
      const strip = voice && spikes.deploy(car);
      if (strip) {
        strip.stopWarning = this.channel.playSpikeWarning(voice);
        this.spoke = true;
        this.runAt = now + 25;
        if (this.queue[0] === 'track') this.queue.shift();
        return;
      }
    }
    // Let an initial sighting and urgent changes of contact through first.
    // Re-check the current situation before every follow-up and reply.
    const head = this.queue[0];
    const reports = wanted.radioReports;
    if (head === 'report' && reports?.gathering(now)) return;
    const emergency = head === 'contact' && Number.isFinite(reports?.changed);
    if (wantedNow && (!head || followUp.has(head) || emergency || this.bulletin.stopping)) {
      const extra = this.bulletin.take(this, reports, ctx, now);
      if (extra) {
        this.channel.play(extra);
        this.spoke = true;
        if (head === 'report') this.queue.shift();
        if (this.queue[0] === 'ack' && this.bulletin.answer) this.queue.shift();
        return;
      }
      if (this.bulletin.stopping) return;
    }
    if (!head) return;
    const line = this.queue.shift();
    if ((line==='check' || line==='seek') && (!searching || !police?.units?.length)) return;
    let parts;
    if (line === 'alert' || line === 'update') {
      parts = description(car, line === 'alert' ? this.variant(line) : line, this.island);
      // The entire plate is now scheduled, even if sight is lost mid-number.
      this.described = this.known;
      this.reading = true;
    } else {
      let name = line;
      if (line === 'contact') name = Math.abs(car.speed) >= 3 ? 'run' : 'seen';
      if (name === 'run' || name === 'track') {
        if (!car || !(Math.abs(car.speed) >= 3)) return;
        this.running = true;
        this.runAt = now + 25;
      }
      if (name === 'seek') {
        // The check may have waited behind a bulletin. Only call out side
        // streets when a car is actually sweeping one of those branches.
        const side = police?.units?.some(u=>!u.release && u.mode==='rail' && u.search?.kind==='side');
        name = side && !police.search?.plan?.fast ? 'seek1' : 'seek2';
      } else if (name !== 'report' && name !== 'out1' && name !== 'onFoot') name = this.variant(name);
      parts = [[name, 0]];
    }
    this.channel.play(parts);
    this.spoke = true;
  }
}
