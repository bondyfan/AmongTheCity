import { peopleReady } from '../../characters/avatars.js';
import { lightKitchen } from './kitchen/lighting.js';
import { updateRoom } from '../../roomlight.js';
import { setCarLod } from '../../vehicles.js';
import { downtown, holdCourtyard } from './downtown.js';
import { paving } from './paving.js';

// CityWorld already streams this tile around the free start. Do not shift
// focus to the camera: that would unload the player's traffic and interiors.
// Check readiness again at the cut if data was absent during the pre-roll.
export function locations(ctx, extended = false, mobile = false, stationOnly = false) {
  const { scene, camera, world } = ctx;
  const sim = world.interiors;
  // The mobile edit requests the full street route after the station.
  // A direct cut can also request it if a prior set failed to load.
  let centre, yard;
  function prepareYard() {
    if (!closed && extended && mobile && !centre) yard ??= holdCourtyard(world);
    return yard;
  }
  function releaseYard() {
    yard?.release();
    yard = null;
  }
  function prepareCentre(staged = false) {
    releaseYard();
    if (!closed) centre ??= downtown(world, extended, staged);
    return centre;
  }
  const road = !stationOnly && extended && !mobile && ctx.filmCache?.() && typeof createImageBitmap === 'function'
    ? paving(ctx) : null;
  const station = () => world.stationPassages?.nearby(0, 0)?.platformsGroup;
  function ready(name) {
    if (name === 'pursuit') return true;
    if (name === 'cigarette') return peopleReady() && prepareCentre()?.ready('miru');
    if (name === 'palac' || name === 'miru') return peopleReady() && prepareCentre()?.ready(name);
    if (name === 'kitchen') return !!sim?.models && peopleReady() && world.terrain?.ready?.(343.6, -280);
    if (name === 'pernerka' || name === 'mason') {
      return world.pernerka?.root?.parent === scene && world.pernerka.root.visible;
    }
    if (name === 'street' && !peopleReady()) return false;
    return station()?.parent === scene;
  }

  // The actual PanelHouse is promoted by the kitchen shot. Resolve its
  // current model, even if a quality change replaced the shell mid-take.
  const visit = { house: null, pos: camera.position };
  const previous = scene.onBeforeRender;
  const bubbles = new Map();
  // The walker is still at the station. Borrow the existing near bodies and
  // wheels for this synchronous camera draw, before the fleet fills its pools.
  const promoted = new Set();
  function restoreCars() {
    for (const mesh of promoted) setCarLod(mesh,true);
    promoted.clear();
  }
  function detailCars() {
    const fleet = ctx.vehicles;
    if (!fleet?.cars || fleet.forceLod) return;
    const {x,z} = camera.position;
    for (const car of fleet.cars) {
      const {mesh} = car;
      if (!mesh?.visible || !mesh.userData?.lod?.far_) continue;
      if ((car.x-x)**2 + (car.z-z)**2 > 54**2) continue;
      if (!promoted.size) queueMicrotask(restoreCars);
      promoted.add(mesh);
      setCarLod(mesh,false);
    }
  }
  let closed = false;
  if (!stationOnly && (!extended || !mobile)) prepareCentre();
  // Chatter runs after the camera. Keep the actual NPCs, dialogue and
  // simulation running. Exclude only the text sprites drawn over their heads
  // (chatbubbles.js) so an unrelated line cannot obscure a gesture.
  function render(renderer, target, eye) {
    previous?.apply(this, arguments);
    if (closed || eye !== camera) return;
    for (const o of scene.children) {
      // Lower presets never attach this layer. Don't walk their blocks.
      if (road && o.name === 'miru-ultra:materials') road.render();
      if (o.isSprite && o.renderOrder === 13 && o.material.map?.isCanvasTexture && !bubbles.has(o)) {
        bubbles.set(o, o.layers.mask);
        o.layers.disableAll();
      }
    }
    // Sky updates the real walker's light AFTER afterCamera. Bind the flat
    // at render time and keep the vehicle instancing hook in the chain.
    if (visit.house) {
      updateRoom(visit, ctx.sky);
      lightKitchen();
    }
  }
  scene.onBeforeRender = render;
  function interior([x, y, z]) {
    for (const {house, damaged} of sim.models.values()) {
      if (!house?.flat || !house.detail || damaged || house.inTransit) continue;
      const { floor, p } = house;
      if (y < floor.y || y > floor.y + floor.h) continue;
      const { cx, cz, ux, uz, vx, vz, hu, hv } = p.fr;
      if (Math.abs((x-cx)*ux + (z-cz)*uz) > hu ||
          Math.abs((x-cx)*vx + (z-cz)*vz) > hv) continue;
      // The shot already borrows InteriorVisit's two lights. Never add
      // lights here: it would rebuild every lit shader on the first frame.
      visit.house = house;
      return true;
    }
    return false;
  }
  function leave() {
    if (!visit.house) return;
    visit.house = null;
    updateRoom(sim.visit, ctx.sky);
  }
  function dispose() {
    closed = true;
    releaseYard();
    restoreCars();
    road?.dispose();
    centre?.release();
    if (scene.onBeforeRender === render) scene.onBeforeRender = previous;
    for (const [o, mask] of bubbles) if (!o.layers.mask) o.layers.mask = mask;
    bubbles.clear();
    leave();
  }
  function releaseCentre() {
    road?.dispose();
    centre?.releaseCentre();
  }
  return { ready, interior, leave, dispose, prepareYard, releaseYard, prepareCentre, releaseCentre, detailCars,
    releaseJunction: () => centre?.release(), paving: road?.request };
}
