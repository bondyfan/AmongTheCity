// Both pins are on walkable paths in the Czech world (miru.js and the
// passage in landmarks-brana.js). Never take a destination from a peer.
export const STOPS = [
  { name: 'Třída Míru', x: 1262, z: -577, clue: 'Na promenádě rozsvítíš skrytou stopu.' },
  { name: 'Zelená brána', x: 1565.4, z: -700.4, clue: 'Pod věží se skrývá část hologramu.' },
];
export const RADIUS = 18;
export const REWARD = 240;
export const ROLES = [
  { name: 'Stopař', rule: 'Jdi po směru šipek.', signs: ['↑','→','↓','←'] },
  { name: 'Zrcadlo', rule: 'Prohoď vlevo a vpravo. Nahoru a dolů platí.', signs: ['↑','←','↓','→'] },
  { name: 'Stín', rule: 'Obrať směr každé šipky.', signs: ['↓','←','↑','→'] },
];
export const isRole = n => Number.isInteger(n) && n >= 0 && n < ROLES.length;
export const isRoute = n => n === 0 || n === 1;
export const stopAt = (route, leg) => STOPS[route ^ leg];
export const distance = (pos, target) => Math.hypot(pos?.x - target.x, pos?.z - target.z);

// A single unbroken light trail. Every pattern fits the pad without wrapping
// or revisiting a tile. The same role gets a different trail on the second leg.
const paths = ['1256987','4785236','9854123','6521478','3698547','7412589','3214569','8963254'];
const deltas = [-3,1,3,-1];

export function puzzle(id, leg, role) {
  const offset = parseInt(id.slice(0, 4), 16) + role * 2 + leg;
  const path = paths[offset % paths.length].slice(0, leg ? 7 : 5);
  const arrows = [];
  for (let i = 1; i < path.length; i++) {
    arrows.push(ROLES[role].signs[deltas.indexOf(path[i] - path[i - 1])]);
  }
  return { start: path[0], solution: path.slice(1), arrows };
}

export function onFoot(ctx) {
  const p = ctx.player;
  return !!p?.grounded && !(ctx.game.car || ctx.game.jet || ctx.game.heli ||
    ctx.trains?.riding || ctx.inInterior?.() || ctx.waterPlay?.active || ctx.hunting?.held ||
    p.transitRide || p.inCar || p.bike || p.boarding || p.exiting || p.ragdoll ||
    p.swimming || p.vault || p.doorAnim || p.held);
}

export function atStop(ctx, stop) {
  const p = ctx.player;
  if (!onFoot(ctx) || !(distance(p.pos, stop) <= RADIUS)) return false;
  const ground = ctx.world?.terrain?.heightAt(p.pos.x, p.pos.z);
  return Number.isFinite(ground) && Math.abs(ground - p.y) < 3;
}
