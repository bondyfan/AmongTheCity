import * as THREE from 'three';
import { makeCarMesh } from '../../vehicles.js';
import { el } from '../../panel.js';
import { difference, formatTime, RADIUS, replayAt } from './race.js';

// Render-only. No seats, collisions, sounds or membership in Vehicles.
// Geometry and the original car materials remain owned by makeCarMesh.
function phantom(kind) {
  const { group } = makeCarMesh(0x288bc3, kind);
  const paint = new THREE.MeshBasicMaterial({ color: 0x54eaff, transparent: true, depthWrite: false, toneMapped: false });
  const glass = new THREE.MeshBasicMaterial({ color: 0x1f85ba, transparent: true, depthWrite: false });
  group.name = 'challenge-ghost';
  group.visible = false;
  group.traverse(o => {
    if (!o.isMesh) return;
    o.castShadow = o.receiveShadow = false;
    const tint = m => m.transparent ? glass : paint;
    o.material = Array.isArray(o.material) ? o.material.map(tint) : tint(o.material);
  });
  return {
    group,
    update(p, car) {
      const d = p ? Math.hypot(p.x - car.x, p.z - car.z) : Infinity;
      group.visible = d > .8 && d < 400;
      if (!group.visible) return;
      const fade = Math.min(1, (d - .8) / 3);
      paint.opacity = .33 * fade;
      glass.opacity = .5 * fade;
      group.position.set(p.x, p.y + .035, p.z);
      group.rotation.y = p.heading;
    },
    dispose() { paint.dispose(); glass.dispose(); },
  };
}

export function makeView(ctx, route, ghost) {
  const rival = ghost && phantom(ghost.kind);
  const root = new THREE.Group(), gate = new THREE.Group();
  const bright = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, toneMapped: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(RADIUS - .4, RADIUS, 48), bright);
  ring.rotation.x = -Math.PI / 2;
  const beacon = new THREE.Mesh(new THREE.ConeGeometry(1.05, 2, 4), bright);
  beacon.rotation.z = Math.PI;
  beacon.position.y = 5;
  gate.add(ring, beacon);
  root.add(gate);
  if (rival) root.add(rival.group);

  const hud = el('div', 'ch-hud'), timer = el('strong'), label = el('span'), split = el('small');
  label.setAttribute('role', 'status');
  hud.append(label, timer, split);
  let current, second, lastTick;
  ctx.scene.add(root);
  document.body.append(hud);
  return {
    update(race, point, distance, car) {
      const end = race.next === route.points.length - 1;
      const near = distance < 420;
      if (current !== point || second !== race.countdown) {
        second = race.countdown;
        label.textContent = !race.next ? second ? 'Start za ' + second : 'Zastav na startu' :
          end ? 'Cíl' : 'Kontrola ' + race.next + ' z ' + (route.points.length - 2);
        split.textContent = race.delta !== null ? 'Rozdíl ' + difference(race.delta) :
          ghost ? 'Duch ' + formatTime(ghost.ms) : '';
        bright.color.setHex(end ? 0xffc054 : 0x63ffd1);
      }
      if (near && (!gate.visible || current !== point || distance < 40)) {
        const height = ctx.world.surfaceY(point.x, point.z)?.y;
        gate.position.set(point.x, (Number.isFinite(height) ? height : car.y) + .16, point.z);
      }
      gate.visible = near;
      current = point;
      if (!race.next) {
        const value = distance >= 1000 ? (distance / 1000).toFixed(1).replace('.', ',') + ' km' : Math.round(distance) + ' m';
        if (timer.textContent !== value) timer.textContent = value;
      } else if (lastTick !== Math.floor(race.ms / 50)) {
        lastTick = Math.floor(race.ms / 50);
        timer.textContent = formatTime(race.ms);
      }
      rival?.update(race.next ? replayAt(ghost, race.ms) : null, car);
    },
    dispose() {
      ctx.scene.remove(root);
      rival?.dispose();
      bright.dispose();
      beacon.geometry.dispose();
      ring.geometry.dispose();
      hud.remove();
    },
  };
}
