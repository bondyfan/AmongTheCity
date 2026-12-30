import { geometryBuffers } from './geometry.js';
import { CHUNK } from '../config.js';
import { fleets } from '../driver-pose/wheel.js';

// The chase camera turns into the lane just after the first throttle.
// Only consider artwork already present in the car's forward view.
function streetPrints(scene, camera, world, car, mall, dx, dz, add) {
  const scale = camera?.projectionMatrix?.elements[0];
  if (!(scale > 0) || !scene) return;
  const ahead = point => {
    const x = point.x-car.x, z = point.z-car.z;
    return (x*dx+z*dz) > Math.abs(x*dz-z*dx)*scale;
  };
  if (ahead(mall.root.position)) add(mall.materials?.brand?.map);
  let bus, patrol;
  for (const other of fleets.get(scene) ?? []) {
    const group = other.mesh;
    if (!group?.visible || group.parent !== scene || !ahead(other)) continue;
    if (!bus && group.userData.fleetIndex != null)
      bus = group.getObjectByName('Transit print')?.material.map;
    if (!patrol && other._cop)
      patrol = group.getObjectByName('patrol-markings')?.material.map;
    if (bus && patrol) break;
  }
  add(bus);
  add(patrol);
  for (const {front} of world.clubs?.sites ?? []) {
    if (!front?.visible || front.parent !== scene || !ahead(front.position)) continue;
    // Both sides of the blade and the sign over the entrance. Do not
    // traverse interiors or read image getters that would paint them now.
    for (const mesh of front.children) {
      if (mesh.visible && mesh.material?.isMeshBasicMaterial && mesh.material.map?.isCanvasTexture)
        add(mesh.material.map);
    }
    break;
  }
}

// The departure from the station reveals the shopping centre and several
// shop signs within a handful of frames. Reuse the normal device cache,
// including its disposal listeners, version checks and ordinary expiry.
export class MobileDrive {
  pending = [];

  advance({cache, device, textures}, {opening, player, world, scene, camera}) {
    const car = !opening && player?.inCar;
    if (!car || (car.ignition !== 'cranking' && car.ignition !== 'running')) {
      this.car = null;
      this.pending.length = 0;
      return;
    }
    if (car !== this.car) {
      this.car = car;
      this.pending.length = 0;
      const mall = world?.interiors?.palac?.k;
      if (!mall?.root?.parent || Math.hypot(car.x, car.z) >= 225 || Math.abs(car.speed) > .5) return;
      const dx = -Math.sin(car.heading), dz = -Math.cos(car.heading);
      const mallPos = mall.root.position;
      if ((mallPos.x-car.x)*dx + (mallPos.z-car.z)*dz <= 0) return;
      const add = source => {
        if (!source || this.pending.includes(source)) return;
        const record = cache.get(source);
        if (!record.vertices && !record.texture) this.pending.push(source);
      };
      add(mall.atlas?.texture);
      const shell = mall.root.getObjectByName('Plášť');
      for (const mesh of shell?.children ?? [])
        if (mesh.geometry?.attributes.position?.count > 100000) add(mesh.geometry);

      // Only resident cells ahead. Reading texture.image while collecting
      // the signs would eagerly repaint every sheet on the same frame.
      const pages = new Set();
      const span = Math.max(Math.abs(dx),Math.abs(dz));
      for (let i=0; i<=2; i++) {
        const x = Math.floor(car.x/CHUNK) + Math.round(i*dx/span);
        const z = Math.floor(car.z/CHUNK) + Math.round(i*dz/span);
        const cell = world.built.get(x+','+z);
        cell?.traverseVisible(mesh => {
          if (mesh.material?.name === 'wordmarks' && mesh.material.map)
            pages.add(mesh.material.map);
        });
        if (pages.size >= 2) break;
      }
      for (const page of [...pages].slice(0,2)) add(page);
      streetPrints(scene, camera, world, car, mall, dx, dz, add);
      this.spacing = this.pending.length > 4 ? 3 : 5;
      this.next = cache.frame + 1;
      return;
    }
    if (!this.pending.length || cache.frame < this.next) return;
    const source = this.pending.shift();
    const record = cache.items.get(source);
    if (!record || record.vertices || record.texture) return;
    if (source.isTexture) textures.map(cache, source);
    else geometryBuffers(device, cache.get(source), source);
    this.next = cache.frame + this.spacing;
  }
}
