// A small visual offset over the sampled pose. Never write into a joint,
// the motion solver or the sockets used for props, combat and hit testing.
import { MathUtils } from 'three';

const { smoothstep, clamp } = MathUtils;
function lookAt(a, b) {
  const p = a.position, q = b.position;
  const angle = Math.atan2(p.x - q.x, p.z - q.z) - a.rotation.y;
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

export function companion(entry, active) {
  let nearest, limit = 3.25 ** 2;
  for (const other of active.values()) {
    if (other === entry || !other.ped || other.ped.state !== 'walk') continue;
    if ((other.ped.pose === 2) !== (entry.ped?.pose === 2)) continue;
    const d = entry.cit.group.position.distanceToSquared(other.cit.group.position);
    if (d < limit || (d === limit && other.seed < nearest?.seed)) { limit = d; nearest = other; }
  }
  return nearest;
}

function pulse(t, duration) {
  return smoothstep(t, 0, .48) * (1 - smoothstep(t, duration, duration + .68));
}

export function react(entry, active, frame, time, amount) {
  const { cit, ped, seed, pose } = entry;
  const { player, dt } = frame;
  const st = cit.state;
  const seated = ped?.pose === 2 && st?.kind === 'sit';
  const self = cit === player?._cit;
  const phone = cit.prop === 'phone';
  const busy = !st || st.actOn || cit.clothes?.hat || cit.clothes?.scarf ||
    (cit.prop && !phone) || (!seated && (st.kind !== 'idle' && st.kind !== 'move')) ||
    (ped ? ped.state !== 'walk' || (frame.climate?.bare && !seated)
      : !self || !player.grounded || player.inCar || player.bike || player.ragdoll ||
        player.held != null || player.aimLock || player.boarding || player.vault ||
        player.swimming || player.exiting || player.doorAnim || cit.clipKey !== 'idle');
  if (busy || !amount) {
    // Let a glance settle as the player takes a step or starts a recorded
    // fidget. A hit, an aimed weapon or a prop takes control immediately.
    const fade = self && !st?.actOn && !player.aimLock && !player.inCar && !player.ragdoll;
    pose.multiplyScalar(fade ? Math.exp(-17 * dt) : 0);
    return;
  }

  const phase = seed % 173;
  const breath = Math.sin(time * (1.43 + (phase % 13) * .026) + phase);
  const still = self || seated || st.kind === 'idle';
  const drift = Math.sin(.59 * time + phase);
  let turn = .076 * drift, nod = .024 * breath;
  let lean = seated ? -.074 - .032 * drift : 0;
  let side = still ? .021 * Math.sin(.82 * time + phase) : 0;
  const other = entry.neighbour;
  if (other && active.has(other.cit) && other.ped.state === 'walk') {
    // The pair shares one beat on both clients. The listener turns later
    // and gives a short nod. Keep the legs anchored throughout.
    const delay = seed > other.seed ? .84 : 0;
    const beat = (time + ((seed ^ other.seed) >>> 0) % 31 - delay) % 9.7;
    const interest = pulse(beat, 2.75);
    const bearing = clamp(lookAt(cit.group, other.cit.group), -1.35, 1.35);
    turn += interest * bearing * (seated ? .40 : .22);
    side -= interest * bearing * .043;
    if (delay) nod -= .097 * pulse(beat - 1.2, .36);
  }
  if (player && ped && !player.inCar) {
    const d = cit.group.position.distanceToSquared(player.mesh.position);
    if (d < 21) {
      const bearing = lookAt(cit.group, player.mesh);
      const passing = (1 - smoothstep(d, 3, 21)) * (1 - smoothstep(Math.abs(bearing), 1.13, 1.83));
      turn += passing * clamp(bearing, -.85, .85) * .39;
      nod += passing * (seated ? .09 : .025);
    }
  } else if (self) {
    const offset = (time + 1.5) % 10;
    turn += .35 + .14 * pulse(offset, 2.35) - .37 * pulse(offset - 5, 1.48);
    side *= 1.4;
  }
  const k = amount * (seated ? smoothstep(st.sitK, .64, 1) : 1);
  // A phone has to keep touching the ear.
  if (phone) { turn *= .12; nod *= .27; lean = 0; side = 0; }
  const follow = 1 - Math.exp(-8 * dt);
  pose.x += (clamp(turn, -.56, .56) * k - pose.x) * follow;
  pose.y += (nod * k - pose.y) * follow;
  pose.z += (lean * k - pose.z) * follow;
  pose.w += (side * k - pose.w) * follow;
}
