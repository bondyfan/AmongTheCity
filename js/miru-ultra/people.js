// Only the nearby, already cast humans get a private material. The crowd owns
// their meshes, LODs, animation, voices and streaming for the entire visit.
import { posing } from './people/pose.js';
import { MathUtils, Vector4 } from 'three';
import { mix32 } from '../characters/cast.js';
import { dress } from './people-surface.js';
import { companion, react } from './people-gaze.js';

const radius = 23;

function distance2(group, camera) {
  return group.position.distanceToSquared(camera.position);
}

function visit(cit, ped) {
  const mesh = cit.parts?.cluster;
  if (!mesh?.geometry.attributes.feature || !mesh.isSkinnedMesh || !cit.avatar?.rig) return;
  const seed = ped ? mix32(ped.pid) : 0;
  const body = dress(mesh, cit.avatar, cit, ped, seed);
  const surfaces = [body];
  if (cit.headAvatar && cit.headAvatar !== cit.avatar) {
    // A custom head is a separate skinned draw. Ignore scarves and props.
    const head = cit.group.children.find(m => m !== mesh && m.isSkinnedMesh && m.geometry.attributes.feature);
    if (head) surfaces.push(dress(head, cit.headAvatar, cit, ped, seed));
  }
  const pose = new Vector4(0,0,0,0);
  return { cit, ped, seed, surfaces, pose };
}

function release(entry) {
  entry.motion?.dispose();
  for (const surface of entry.surfaces) surface.dispose();
}

export function createLayer(ctx) {
  const active = new Map();
  let nextScan = 0;
  function add(cit, ped, frame) {
    if (!cit?.human || active.has(cit) || cit.group.parent !== frame.scene ||
        distance2(cit.group, frame.camera) > radius * radius) return;
    const entry = visit(cit, ped);
    if (entry) active.set(cit, entry);
  }
  return {
    update(frame) {
      const { player, camera, peds, now, weight, scene } = frame;
      add(player?._cit, null, frame);
      // The live array is bounded by the local simulation. No world traversal
      // or changes to the schedules, even as new blocks stream into view.
      if (now >= nextScan) {
        nextScan = now + 180;
        for (const p of peds?.peds ?? []) add(p.cit, p, frame);
        const host = globalThis.__atc;
        if (host?.scene === scene && host.net) {
          for (const peer of host.net.remotes.values()) add(peer.cit, null, frame);
        }
        for (const entry of active.values()) entry.neighbour = companion(entry, active);
      }
      const time = peds?.now?.() ?? now * .001;
      for (const [cit, entry] of active) {
        const d2 = distance2(cit.group, camera);
        if (cit.group.parent !== scene || d2 > (radius + 2) ** 2 ||
            entry.surfaces.some(s => s.mesh.material !== s.material)) {
          release(entry);
          active.delete(cit);
          continue;
        }
        const amount = weight * (1 - MathUtils.smoothstep(Math.sqrt(d2), 11, radius));
        react(entry, active, frame, time, amount);
        if (entry.motion === undefined && (cit === player?._cit || entry.ped?.pose===2)) {
          entry.motion = posing(cit,entry.ped,entry.surfaces,entry.pose) ?? null;
        }
        const solved = entry.motion?.update(frame, amount) ?? 0;
        const styled = cit.cut || cit.fittingHair || cit.parts.cluster.children.some(m=>m.name==='MX helmet');
        const ownHair = cit === player?._cit && !cit.clothes?.hat && !styled &&
          (cit.headAvatar?.id==='m08' || cit.headAvatar?.id==='m01');
        const seatHair = entry.ped?.pose===2 && !cit.worn && cit.avatar.id==='f02' && !cit.outfit?.role;
        entry.surfaces.at(-1).groom(amount>.38 && (ownHair || (seatHair && !styled)));
        const blink = (now*.001 + entry.seed%31) % (4.39+(entry.seed%7)*.29);
        for (const surface of entry.surfaces) {
          surface.pose.copy(entry.pose);
          // A separate skinned cut follows the skull, without the shader's
          // extra glance. Never move the face independently of it.
          if (styled || cit.state.kind==='proc') surface.pose.set(0,0,0,0);
          if (entry.ped && solved) surface.pose.multiplyScalar(1-solved);
          surface.strength.value = amount;
          surface.face.z = amount*MathUtils.smoothstep(blink,0,.072)*(1-MathUtils.smoothstep(blink,.09,.19));
          if (surface.shades) {
            surface.shades.accessory.visible = amount > .27 && !frame.climate?.bare &&
              (frame.climate?.wet ?? 0) < .3 && (frame.sky?.nightK ?? 0) < .25;
          }
        }
      }
    },
    dispose() {
      for (const entry of active.values()) release(entry);
      active.clear();
    },
  };
}
