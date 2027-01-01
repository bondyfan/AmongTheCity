import { roofFrame } from './prologue-route.js';
import { world2, deckY } from './prologue-roof.js';
import { stepUp, plantStep } from './prologue-stepup.js';

// After the call the roof is his to walk, but not to fall from: the felt is a
// deck with an edge he cannot cross, and the one way down is the cat ladder on
// the end wall. E takes hold of it, S climbs down (W back up), and the clock
// runs the whole time.
const LADDER = { x: -3.6, z: -0.36 }, // on the outside face of the end wall
  REACH = 1.7,
  DOWN = 2.45, // m/s on the rungs
  UP = 2.0;
// what stands on the deck, as boxes in the roof frame: [x0, x1, z0, z1]
const solids = [
  [.62, 3.8, 7.62, 11.05], // stair head, including its ladder
  [-3.0, -2.1, 4.35, 5.45], // chimney
  [2.6, 3.5, 12.85, 13.95], // chimney
  [-1.25, 0.65, 6.2, 7.6], // skylight
  [1.4, 2.4, 1.7, 2.7], // hatch
  [-2.24, -.61, 1.78, 2.4], // crate, folding chair and bottles
  [.22, 1.13, 2.72, 3.08], // twin stacks
  [3.2, 3.6, 3.9, 4.3],
  [-1.08, -.72, 9.52, 9.88],
  [-3.75, -3.25, 13.95, 14.45],
  [-4.6, -3.76, 8.24, 10.46], // dishes and their arms
];
// Never push a walker through a parapet or into the next solid when
// two clearance zones overlap. Try the nearest clear face first.
function clearProps(p, r) {
  const inside = (x, z) => solids.some(([a,b,c,d]) => x > a-r && x < b+r && z > c-r && z < d+r);
  if (!inside(p.x, p.z)) return;
  let best = Infinity, nx = p.x, nz = p.z;
  function offer(x,z) {
    const dist = (x-p.x)**2 + (z-p.z)**2;
    if (dist >= best || Math.abs(x) > 4.3-r || z < .5+r || z > 24.6-r || inside(x,z)) return;
    best = dist;
    nx = x;
    nz = z;
  }
  for (const [a,b,c,d] of solids) {
    offer(a-r, p.z);
    offer(b+r, p.z);
    offer(p.x, c-r);
    offer(p.x, d+r);
  }
  p.x = nx;
  p.z = nz;
}
const sin = Math.sin(roofFrame.h),
  cos = Math.cos(roofFrame.h);
const local = (x, z) => ({ x: (x - roofFrame.x) * cos - (z - roofFrame.z) * sin, z: (x - roofFrame.x) * sin + (z - roofFrame.z) * cos });

export function roofWalk(world, player, input) {
  let state = 'off', // 'roof' free on the deck, 'ladder' on the rungs
    top = 0,
    foot = 0,
    height = 0, // feet above the ladder's foot
    approach, crossing = 0, returning = false;
  function place(x, y, z, h) {
    const p = world2(x,z);
    Object.assign(player.pos,p);
    player.y = y;
    player.vy = player.speed = 0;
    player.grounded = true;
    player.heading = h;
    player.mesh.position.set(p.x, y, p.z);
    player.mesh.rotation.y = h;
    player._stand();
  }
  // Step onto the landing, turn between the rails, then back onto the rungs.
  // Use the very same path in reverse if he climbs back to the roof.
  function cross(t) {
    const j = player._cit.parts;
    const smooth = k => k <= 0 ? 0 : k >= 1 ? 1 : k*k*(3-2*k);
    const inPlace = smooth(t/.47);
    const turn = smooth((t-1.11)/.44);
    const out = smooth((t-1.48)/.44);
    const step = stepUp(Math.min(1, Math.max(0, (t-.46)/.72)));
    const heading = roofFrame.h + (1-inPlace)*approach.angle + turn*Math.PI;
    const x = LADDER.x + (approach.x-LADDER.x)*(1-inPlace);
    const z = .98 + (approach.z-.98)*(1-inPlace) - step.forward*.83 - .81*out;
    const y = top + .60*step.up + step.dip - .3*smooth((t-1.8)/.26);
    place(x,y,z,heading);
    if (player._cit.human) player._cit.state.kind = 'proc';
    if (step.step > 0 && step.step < 1)
      plantStep(j,step,player.mesh.scale.y,.83,.60);
    const sway = .26*Math.sin(inPlace*2*Math.PI) + .17*Math.sin(turn*2*Math.PI) - .36*Math.sin(out*Math.PI);
    j.legR.rotation.x += sway;
    j.legL.rotation.x -= sway;
    j.torso.rotation.x = step.lean - .14*out;
    j.armL.rotation.x = step.arm + .36*turn + .64*out;
    j.armR.rotation.x = .55*step.arm + .48*turn + .5*out;
    j.head.rotation.x = -.3;
  }
  const onDeck = (p, pad = 0) => p.x > -4.3 - pad && p.x < 4.3 + pad && p.z > 0.5 - pad && p.z < 24.6 + pad;
  return {
    get state() {
      return state;
    },
    ladderTop() {
      const p = world2(LADDER.x, 0.9);
      return { x: p.x, y: top, z: p.z, compact: true };
    },
    // Hand the roof over to the player where the film left him.
    begin() {
      state = 'roof';
      top = deckY(world) + 0.035;
      const f = world2(LADDER.x, -1.2);
      foot = world.terrain.heightAt(f.x, f.z);
    },
    // --- the deck, for the world's support and collision (see prologue.js)
    carrying(x, z) {
      return state === 'roof' && onDeck(local(x, z), 0.4);
    },
    support() {
      return top;
    },
    // ONLY A WALKER WHO IS ON THE DECK. This used to pull ANY point the world
    // asked about onto the roof, from anywhere: the helicopters parked at the
    // airports ask world.collide every frame, so they were carried to this
    // roof in Kolín and dropped beside the house (Frank, 25 Nov 2026: "jak
    // potom slízá z toho baráku, tak tam jsou nějaké vrtulníky").
    collide(pos, r, opts) {
      if (state !== 'roof' || !opts?.interior) return false;
      const p = local(pos.x, pos.z),
        x0 = p.x,
        z0 = p.z;
      if (!onDeck(p, 1.5)) return false;
      if (Number.isFinite(opts.yHi) && Number.isFinite(opts.yLo) && (opts.yHi < top - 0.5 || opts.yLo > top + 2.5)) return false;
      p.x = Math.max(-4.3 + r, Math.min(4.3 - r, p.x));
      p.z = Math.max(0.5 + r, Math.min(24.6 - r, p.z));
      clearProps(p, r);
      if (p.x === x0 && p.z === z0) return false;
      Object.assign(pos, world2(p.x, p.z));
      return true;
    },
    // --- the ladder
    near() {
      if (state !== 'roof') return false;
      const p = local(player.pos.x, player.pos.z);
      return p.x < -2.52 && Math.hypot(p.x - LADDER.x, p.z - 0.9) < REACH;
    },
    mount() {
      if (!this.near()) return false;
      state = 'ladder';
      approach = local(player.pos.x,player.pos.z);
      const angle = player.heading - roofFrame.h;
      approach.angle = Math.atan2(Math.sin(angle),Math.cos(angle));
      crossing = 0;
      returning = false;
      height = top + 0.3 - foot;
      player._stand();
      return true;
    },
    // Writes the body while he is on the rungs; false when he is not.
    pose(dt) {
      if (state !== 'ladder') return false;
      const keys = input.keys;
      const move = input.touch?.active ? -input.touch.mz * (input.touch.mz > 0 ? DOWN : UP)
        : (keys.has('KeyS') || keys.has('ArrowDown') ? -DOWN : 0) + (keys.has('KeyW') || keys.has('ArrowUp') ? UP : 0);
      if (crossing < 2.06 || returning) {
        const previous = crossing;
        crossing = Math.max(0,Math.min(2.06,crossing + (returning ? -dt : dt)));
        cross(crossing);
        if ((previous < 1.53) !== (crossing < 1.53)) this.turned = true;
        if (returning && !crossing) {
          state = 'roof';
          place(LADDER.x,top,.98,roofFrame.h);
        }
        return true;
      }
      height = Math.min(top + .3 - foot, height + move*dt);
      if (height >= top + .3 - foot && move > 0) {
        returning = true;
        approach = { x:LADDER.x, z:.98, angle:0 };
      }
      const leave = Math.max(0,1 - height/.77);
      const z = LADDER.z - .3 - .68*leave*leave;
      if (height <= 0) {
        const g = world2(LADDER.x,z);
        place(LADDER.x,world.heightAt(g.x,g.z),z,roofFrame.h);
        state = 'off';
        return true;
      }
      place(LADDER.x,foot+height,z,roofFrame.h+Math.PI);
      if (player._cit.human) player._cit.state.kind = 'proc';
      // Take two rungs per stride. Phase stays locked when he stops or reverses.
      const descent = top + .3 - foot - height, phase = descent * Math.PI/.6;
      const swing = Math.sin(phase), j = player._cit.parts;
      const reach = Math.min(1,descent/1.12), grip = 1-leave;
      const legs = Math.min(1,descent/.35)*grip;
      j.torso.rotation.x = (-.14+.05*reach)*grip;
      j.head.rotation.x = (-.30 + .05*reach*Math.cos(phase))*grip;
      j.armL.rotation.x = (1 + reach*(1.39 + .32*swing))*grip;
      j.armR.rotation.x = (.98 + reach*(1.41 - .32*swing))*grip;
      j.elbowL.rotation.x = (.48 + .23*swing)*legs;
      j.elbowR.rotation.x = (.48 - .23*swing)*legs;
      j.legL.rotation.x = (.53 - .33*swing)*legs;
      j.legR.rotation.x = (.53 + .33*swing)*legs;
      j.kneeL.rotation.x = (-.65 + .49*swing)*legs;
      j.kneeR.rotation.x = (-.65 - .49*swing)*legs;
      return true;
    },
    // 0 at the top … 1 on the ground, for the HUD
    get progress() {
      return 1 - Math.max(0, height) / Math.max(1, top + .3 - foot);
    },
  };
}
