import { makeBoard, reset, turn } from './tiles.js';

const clamp = (v, min, max) => Math.min(max, Math.max(min, v));
const totals = [0, 3, 4, 6, 2, 3];

function prepare(s) {
  s.elapsed = 0;
  s.phase = 'ready';
  if (s.mode === 'tiles') {
    s.board = makeBoard(s.tier, s.round, s.skill, s.random);
    return;
  }
  const analog = s.mode === 'dial';
  const right = s.value < .5;
  // Even the widest successful band stays on one side of the midpoint.
  // An early release must never put the hand inside the next band.
  s.target = right ? .67 + .17 * s.random() : .33 - .17 * s.random();
  if (analog) {
    s.pad = right ? 1 : 0;
    s.rest = s.value;
    s.radius = (s.tier === 1 ? .116 : .082) + .032 * s.skill;
    s.speed = (s.tier === 1 ? .54 : .61) * (s.slow ? .6 : 1);
  } else {
    // Guarantee both lanes appear. The marker keeps its momentum on a hit.
    if (s.round % 2 === 0) s.pad = s.random() > .5 ? 1 : 0;
    else s.pad = 1 - s.pad;
    s.radius = .086 + s.skill * .036;
    s.speed = (.49 + .019 * s.round) * (s.slow ? .58 : 1);
  }
}

export function createMechanism({tier, skill, seed, tool, slow = false}) {
  tier = clamp(Math.floor(Number(tier) || 1), 1, 5);
  skill = clamp(Number(skill) || 0, 0, 1);
  const mode = tier < 3 ? 'dial' : tier === 3 ? 'pulse' : 'tiles';
  const matched = tool === ({ dial: 'hands', pulse: 'starter', tiles: 'decoder' })[mode];
  const random = () => (seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296;
  const s = {
    tier, mode, skill: skill * .8 + (matched ? .2 : 0), random, slow,
    total: totals[tier], round: 0, held: null, direction: 1,
    value: mode === 'pulse' ? .03 : random() < .5 ? .18 : .82,
  };
  prepare(s);
  return s;
}

export const inZone = s => Math.abs(s.value - s.target) <= s.radius;

function strike(s, reason, severity) {
  s.phase = 'error';
  s.reason = reason;
  s.elapsed = 0;
  s.held = null;
  return { sound: 'error', severity: clamp(severity * (1 - .18 * s.skill), .1, 1) };
}

function hit(s) {
  s.held = null;
  s.elapsed = 0;
  s.phase = s.round + 1 === s.total ? 'success' : 'hit';
  return { sound: s.phase };
}

export function press(s, pad) {
  if (s.phase !== 'ready' || s.held != null) return;
  if (s.mode === 'tiles') {
    if (!Number.isInteger(pad) || !s.board.cells[pad]) return;
    turn(s.board, pad);
    if (s.board.connected) return hit(s);
    if (!s.board.left) return strike(s, 'Došly tahy. Zkus to znovu.', .48);
    return { sound: 'tile' };
  }
  if (pad !== 0 && pad !== 1) return;
  if (s.mode === 'pulse') {
    if (pad !== s.pad) return strike(s, 'Jiná značka', .43);
    if (!inZone(s)) {
      const early = (s.target - s.value) * s.direction > 0;
      return strike(s, early ? 'Moc brzy' : 'Pozdě', .26 + .42 * Math.abs(s.target - s.value));
    }
    return hit(s);
  }
  s.held = pad;
  s.elapsed = 0;
  return { sound: 'press' };
}

export function release(s) {
  if (s.held == null) return;
  s.held = null;
  if (inZone(s)) return hit(s);
  // A stray touch doesn't cost a tool. Short taps can't ratchet the hand.
  if (s.elapsed < .135) {
    s.value = s.rest;
    return;
  }
  const short = (s.value - s.target) * (s.target - s.rest) < 0;
  return strike(s, short ? 'Moc brzy' : 'Přetočeno', .23 + .52 * Math.abs(s.target - s.value));
}

export function interrupt(s) {
  if (s.held != null) {
    s.held = null;
    s.value = s.rest;
    s.elapsed = 0;
  }
}

export function tick(s, dt) {
  s.elapsed += dt;
  if (s.phase !== 'ready') {
    const delay = { hit: .32, error: .72, success: .48 }[s.phase];
    if (s.elapsed < delay) return;
    if (s.phase === 'success') return { finished: true };
    if (s.phase === 'hit') {
      s.round++;
      prepare(s);
    } else {
      if (s.mode === 'dial') s.value = s.rest;
      if (s.mode === 'tiles') reset(s.board);
      if (s.mode === 'pulse') {
        s.direction = s.target > .5 ? 1 : -1;
        s.value = s.direction === 1 ? .03 : .97;
      }
      s.phase = 'ready';
      s.elapsed = 0;
    }
    return { redraw: true };
  }
  if (s.mode === 'pulse') {
    s.value += dt * s.speed * s.direction;
    if (s.value > 1 || s.value < 0) {
      s.value = s.value > 1 ? 2 - s.value : -s.value;
      s.direction *= -1;
    }
  }
  if (s.held != null) {
    const distance = s.elapsed * s.speed * Math.min(1, .52 + s.elapsed * .78);
    s.value = clamp(s.rest + (s.held ? distance : -distance), 0, 1);
    if (s.value === 0 || s.value === 1) return strike(s, 'Na dorazu', .62);
  }
}
