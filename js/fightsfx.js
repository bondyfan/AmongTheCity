import { fightBank } from './fight-bank.js';
export { FIGHT_SOUNDS } from './fight-bank.js';

const body = actor => actor._cit ?? actor.cit ?? actor.r?.body ?? actor;

// The avatar can change without replacing the Player. Prefer the actual rig
// over the fallback archetype, including after a crowd detail upgrade.
export function fightVoice(actor, self) {
  const b = body(actor);
  const sex = b.avatar?.sex ?? b.arch?.sex ?? actor.arch?.sex;
  const arch = b.arch?.key ?? actor.look?.archetype ?? actor.arch;
  const female = sex ? sex === 'f' : b.outfit?.fem ?? arch?.[0] === 'f';
  return female ? 'f1' : self ? 'm1' : 'm2';
}

function at(actor, height) {
  const pos = actor.pos ?? actor;
  const floor = actor.pos ? actor.y : actor.mesh?.position?.y ?? actor.floor;
  return { x: pos.x, z: pos.z, y: Number.isFinite(floor) ? floor + height : undefined };
}

// One conversation at the listener. No timers, delayed downloads or queued
// replies. Deadlines use the sound clock even when physics catches up.
export function fightSfx(audio, chatter, bank = fightBank(audio), random = Math.random) {
  let vocalUntil = 0, wordsAt = 0, lastSelf = null, lastWords = -Infinity;
  let lastSwing = -Infinity, breathAt = Infinity, streak = 0, lastMotion = -Infinity;
  let bullet = 0, contactRequested = false;

  function prepareContact() {
    if (contactRequested) return;
    bank.warm('contact');
    contactRequested = true;
  }

  function prepare(actor, self = true) {
    prepareContact();
    bank.warm('motion');
    if (chatter?.voiceOn !== false && chatter?.enabled !== false) bank.warm(fightVoice(actor, self));
  }

  function vocal(actor, self, key, gain) {
    const now = bank.clock();
    if (now == null || now < vocalUntil || actor.dead || chatter?.voiceOn === false ||
        chatter?.enabled === false || bank.speaking()) return false;
    const words = key === 'attack' || key === 'reply';
    if (words && (now < wordsAt || (self === lastSelf && now - lastWords < 6))) return false;
    const voice = fightVoice(actor, self);
    if (voice === 'f1' && !self && words) key = key === 'attack' ? 'foeAttack' : 'foeReply';
    const duration = bank.play(voice, key, gain * (chatter?.volume ?? 1), at(actor, 1.53), words ? 28 : 18);
    if (!duration) return false;
    const gap = words ? .38 : .16;
    vocalUntil = now + duration + gap;
    if (words) {
      wordsAt = now + 2.7 + random() * 1.1;
      lastSelf = self;
      lastWords = now;
    }
    chatter?.reserveFight?.(duration + gap);
    body(actor).talk?.(duration - .055);
    return true;
  }

  function motion(key, gain, point) {
    const now = bank.clock();
    if (now == null || now < lastMotion + .25) return;
    if (bank.play('motion', key, gain, point, 15)) lastMotion = now;
  }

  return {
    prepare,
    windup(move, actor, self) {
      prepare(actor, self);
      chatter?.reserveFight?.(.7);
      const heavy = move.sfx === 'heavy';
      if (heavy || random() < .46) motion(heavy ? 'scuff' : 'cloth', heavy ? .14 : .105, at(actor, heavy ? .1 : 1.25));
    },
    swing(move, actor, self) {
      const now = bank.clock();
      const heavy = move.sfx === 'heavy' || move.counter;
      const pos = at(actor, move.isKick ? .6 : 1.36);
      const yaw = actor.heading || 0, side = move.hand === 'L' ? -.23 : .23;
      pos.x += Math.cos(yaw) * side - Math.sin(yaw) * .32;
      pos.z -= Math.sin(yaw) * side + Math.cos(yaw) * .32;
      bank.play('motion', heavy ? 'air' : 'whiff', heavy ? .24 : .185, pos, 20);
      if (now == null) return;
      if (self) {
        streak = now - lastSwing < 1.35 ? streak + 1 : 1;
        lastSwing = now;
        breathAt = streak >= 3 ? now + .92 : Infinity;
      }
      const call = self ? heavy || move.key === 'cross' || random() < .3 : random() < .43;
      if (call && vocal(actor, self, 'attack', self ? .57 : .49)) return;
      if (random() < (heavy ? .54 : .24)) vocal(actor, self, 'effort', heavy ? .39 : .30);
    },
    hit(move, actor, self, killed = false, foot = null) {
      const key = move.isKick ? 'kick' : move.counter ? 'hook' : move.key;
      const hard = key === 'hook' || key === 'kick';
      const pos = foot ?? at(actor, move.hit === 'hitHead' ? 1.51 : 1.2);
      const gain = move.key === 'pushKick' ? .68 : hard ? .94 : key === 'jab' ? .7 : .81;
      // Each take already contains the skin snap, body impact and fabric.
      // Keep them sample-aligned even when the spatial voice pool is busy.
      bank.play('contact', key, gain, pos, hard ? 44 : 33);
      if (killed || actor?.breed?.key) return; // Dogs supply their own yelp.
      if (!hard && (self || random() < .67) && vocal(actor, self, 'reply', .53)) return;
      if (hard || random() < .72) vocal(actor, self, 'pain', hard ? .50 : .40);
    },
    block(actor, perfect, self) {
      bank.play('contact', perfect ? 'guard' : 'parry', perfect ? .74 : .53, at(actor, 1.36), 27);
      motion('cloth', .17, at(actor, 1.24));
      if (random() < .38) vocal(actor, self, 'effort', .25);
    },
    fall(x, z) {
      bank.play('motion', 'floor', .79, { x, z }, 39);
      motion('cloth', .26, { x, z });
    },
    recover(actor) { vocal(actor, false, 'breath', .3); },
    update(player) {
      // The first jab lands only 140 ms after the press. Get the impacts
      // on foot, after the opening, and leave voices and motion on demand.
      if (player) prepareContact();
      if (breathAt === Infinity) return;
      const now = bank.clock();
      if (!player || now == null || now >= breathAt) {
        if (player && now != null && now - breathAt < .25) vocal(player, true, 'breath', .30);
        breathAt = Infinity;
      }
    },
    reset() {
      breathAt = Infinity;
      lastSwing = lastMotion = lastWords = -Infinity;
      vocalUntil = wordsAt = streak = 0;
      lastSelf = null;
    },
    // Preserve the existing standalone bullet path.
    grunt(male, x, z, vol = .8) {
      const prefix = male ? 'fight_grunt_m_' : 'fight_grunt_f_';
      try { audio?.sfxAt?.(prefix + (1 + bullet++ % (male ? 3 : 2)), vol, x, z, 60); } catch { /* optional audio */ }
    },
  };
}
