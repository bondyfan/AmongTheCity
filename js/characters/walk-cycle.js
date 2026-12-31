import { pickGait } from './animset.js';
import { mix32 } from './cast.js';
import { WALK } from '../config.js';

// Use a slightly different point on the *recorded* gait curve. The pelvis,
// shoulders and arm swing then change with the stride that the feet take.
// Keep a single choice for the whole life of the body, even in a batch.
export function walkStyle(seed, archetype, posture) {
  const personal = mix32(seed, 0x7ad1) / 4294967296 - .5;
  const shorter = archetype === 'm90' ? .09 : archetype === 'f60' || archetype === 'm60' ? .035 : 0;
  return personal * .22 - shorter - .075 * (posture?.width ?? 0);
}

// The route is sampled at shared time, whereas the simulation's dt is read
// earlier and capped at 50 ms. Dividing route progress by that dt makes a
// steady walker alternate between walking and jogging. Use the same two
// samples for time and ground distance, filtering only the choice of gait.
export function stepWalker(p, elapsed, nominal, speed) {
  const stride = p.stride;
  const pos = p.mesh.position;
  const dx = p.x - pos.x, dz = p.z - pos.z;
  stride.metres = Math.sqrt(dx * dx + dz * dz);
  if (!(elapsed > 0 && elapsed <= .3) || stride.metres > .12 + elapsed * 7) {
    // Rebase after a clock correction or teleport. No retroactive strides.
    stride.metres = 0;
    stride.speed = nominal;
  } else {
    const observed = Math.max(.3, Math.min(7, stride.metres / elapsed));
    stride.speed = stride.speed > 0
      ? stride.speed + (observed - stride.speed) * (1 - Math.exp(-elapsed * 10))
      : nominal;
  }
  p.animate(p.walkT, Math.max(.3, Math.min(1.3, stride.speed / 1.4)), 0, speed, false, stride);
  stride.metres = 0; // a second pose for a new LOD must not walk these metres twice
}

// Keep the cached ground query and collision height intact. Ease only
// small visual changes between samples, never a new floor or a seat.
export function walkHeight(from, ground, elapsed) {
  if (!(elapsed > 0 && elapsed <= .3) || Math.abs(ground - from) > .35) return ground;
  return ground + (from - ground) * Math.exp(-elapsed * 18);
}

// st.v is the actual speed in model metres. The blend and cycle length
// must use the same pair of clips, including when a body changes detail.
export function advanceCycle(st, gaits, walkT, velocity, size, scale, runK, backwards, sample) {
  let d = Number.isFinite(st.lastT) && Number.isFinite(walkT) ? walkT - st.lastT : 0;
  if (Number.isFinite(walkT)) st.lastT = walkT;
  if (d > Math.PI || d < -Math.PI) d = Math.atan2(Math.sin(d), Math.cos(d));
  const distance = (sample?.metres ?? Math.abs(d) / 1.6) / scale;
  const v = sample ? sample.speed / scale : velocity;
  const walk = Math.min(1, Math.max(0, (3.4 - v) / 1.5));
  const speed = v * (1 + st.style * walk);
  const g = pickGait(gaits, Math.max(speed, runK > .5 ? 3.2 : 0), size, st.gait);
  // A short walker can already sample a jog at the normal street pace
  // (up to 1.57 / .9 model m/s). Fade on travel speed, not the clip name.
  if (st.posture?.feet || st.playerFeet) {
    // The player's walk limit is in world m/s. Even the normal W pace
    // exceeds the pedestrian fade limit in model space.
    const fade = st.playerFeet ? 1 - (v * scale - WALK.walk) / .65 : (2.4 - v) / .65;
    const u = backwards || runK > .5 ? 0 : Math.min(1, Math.max(0, fade));
    g.footWeight = u * u * (3 - 2 * u);
  }
  // Below the slowest recording, slow its cadence. The pose still spans
  // the full distance, so shortening only its clock would drag the shoe.
  if (st.posture && g.a && g.a === gaits[0] && g.a === g.b) g.stride = g.a.stride * size;
  const phase = st.phase + (backwards ? -distance : distance) / g.stride;
  st.phase = phase - Math.floor(phase);
  st.v = velocity; // also read by the collision response
  st.poseV = v;
  // Preserve the player's original clip selection while the run key is
  // held during acceleration. The stride clock alone gets the run floor.
  if (runK > .5 && speed < 3.2) pickGait(gaits, speed, size, st.gait);
}
