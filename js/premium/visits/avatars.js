import { PLAYER_SCALE, WALK } from '../../config.js';
import { makeCitizen } from '../../citizen.js';
import { depth, edge } from '../garages/layout.js';

// Rooms renders the real city. This separate garage scene has its own metre
// frame and only receives local footsteps of confirmed, still-present guests.
export function garagePeople(onStep, peers) {
  const people = new Map();
  function release(id, actor) {
    actor.cit.group.removeFromParent();
    actor.cit.dispose();
    people.delete(id);
  }

  const off = onStep((elapsed, space) => {
    const dt = Math.min(.1, elapsed);
    if (!(dt > 0) || !space?.scene) return;
    const poses = peers();
    for (const [id, actor] of people) {
      if (!poses.some(m => m.id === id && m.pose)) release(id, actor);
    }
    for (const { id, pose } of poses) {
      if (!pose) continue;
      const [x, z, yaw] = pose;
      if (Math.abs(x) > edge || z < -depth || z > 0) continue;
      let actor = people.get(id);
      if (!actor) {
        const cit = makeCitizen({ uid:id });
        cit.group.scale.setScalar(PLAYER_SCALE);
        cit.group.position.set(x, 0, z);
        cit.group.rotation.y = yaw;
        space.scene.add(cit.group);
        actor = { cit, stride:0 };
        people.set(id, actor);
      }
      const { group } = actor.cit;
      const pos = group.position;
      const dist = Math.hypot(x - pos.x, z - pos.z);
      const k = Math.min(1 - Math.exp(-dt * 9), 4.8 * dt / Math.max(.001, dist));
      pos.x += (x - pos.x) * k;
      pos.z += (z - pos.z) * k;
      const turn = yaw - group.rotation.y;
      group.rotation.y += Math.atan2(Math.sin(turn), Math.cos(turn)) * (1 - Math.exp(-dt * 10));
      group.visible = Math.hypot(space.pos.x - pos.x, space.pos.z - pos.z) > .52;
      actor.stride += dist * k * 1.6;
      const speed = dist * k / dt;
      actor.cit.walk(actor.stride, Math.min(1.25, speed / WALK.jog), 0, speed);
    }
  });
  return () => {
    off();
    for (const [id, actor] of people) release(id, actor);
  };
}
