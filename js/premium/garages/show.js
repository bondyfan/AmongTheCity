import * as T from 'three';
import { kindOf, makeCarMesh, carLabel } from '../../vehicles.js';
import { setCarState } from '../../carmesh.js';
import { POOL_LAYER } from '../../carinstances.js';
import { restoreParts } from '../../shot-car.js';
import { applyAppearance } from '../tuning/appearance.js';
import { bays } from './layout.js';
import { buildRoom } from './room.js';

// These are display meshes in a separate interior. Never add anything to
// Vehicles, parked, the city scene or the save. In particular the active
// car stays at its real parking spot, with its cargo and original identity.
export function makeShow(rows) {
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(74, 1, .035, 45);
  // Assemble each stand away from the city instance pools. The wheels
  // already have their own transforms and can be drawn directly here.
  camera.layers.enable(POOL_LAYER);
  const boxes = rows.map((row, i) => {
    const { len, wid } = kindOf(row.kind);
    return { ...bays[i], row, w: len, d: wid, label: carLabel(row.kind) };
  });
  const cleanRoom = buildRoom(scene, boxes);
  let count = 0;

  function style(box) {
    box.release = applyAppearance(box.mesh, box.row, box.row.appearance);
    box.plate = box.row.appearance.plate || box.mesh.userData.registration;
  }

  function addOne() {
    if (count === boxes.length) return;
    const box = boxes[count++], row = box.row;
    const { group, wheels } = makeCarMesh(row.color, row.kind, row.look);
    box.mesh = group;
    setCarState(group, false, false);
    if (row.flatTyres || row.brokenLamps)
      restoreParts({ mesh: group, wheels, kind: row.kind }, row);
    style(box);
    const stand = new T.Group();
    stand.name = 'Stání ' + box.number;
    stand.position.set(box.x, .006, box.z);
    stand.rotation.y = box.yaw;
    stand.add(group);
    scene.add(stand);
  }

  function restyle(id, appearance) {
    const box = boxes.find(item => item.row.id === id);
    if (!box) return;
    box.row.appearance = appearance;
    if (!box.mesh) return;
    box.release?.();
    style(box);
  }

  function dispose() {
    for (const { mesh, release } of boxes) {
      if (!mesh) continue;
      release?.();
      // Removing each mesh also unregisters its body material and wheels.
      mesh.removeFromParent();
      for (const piece of mesh.userData.shotMeshes ?? []) piece.geometry.dispose();
    }
    cleanRoom();
    scene.clear();
  }

  return { scene, camera, boxes, addOne, restyle, dispose };
}
