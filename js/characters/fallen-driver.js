// An injured or dead driver stays in this car. The ordinary seated atlas is
// shared, so the wounded body gets a private portrait of the same skeleton.
// At rest it only needs another draw when the viewing direction changes.
import { Vector2, Vector3 } from 'three';
import { SIT_DROP } from '../seating.js';
import { AHEAD, BACK, viewAzimuth, viewIndex } from './seatrows.js';
import { chooseCollapse } from '../driver-pose/collapse.js';

const occupied = new Set();
// Hand off a visible stock skeleton to its car on the very first hit.
// Neither the shared atlas row nor a transient street view owns it after that.
export const stockBodies = new WeakMap();
export const casualties = new WeakMap();
const eye = new Vector3();
const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
export const FALL_TIME = .85;
export const FALL_WIDTH = 1.18;
export const FALL_CENTRE = .18;

// Keep both hips on the cushion and legs at the pedals. The hands drop
// first. The spine folds towards the console, the head lags and settles.
export function slumpPose(body, t, side) {
  const arms = ease(t / .34), neck = ease((t - .09) / .49);
  const tilt = ease((t - .035) / .58) + .065 * Math.sin(Math.PI * ease((t - .49) / .36));
  if (!body) return tilt;
  body.sitPose(1,1);
  const p = body.parts;
  p.torso.rotation.set(.16 - .32 * tilt, -.09 * side * tilt, -.54 * side * tilt);
  p.chest.rotation.x -= .17 * tilt;
  p.chest.rotation.z = -.22 * side * tilt;
  p.head.rotation.x -= .52 * neck;
  p.head.rotation.y = .28 * side * neck;
  p.head.rotation.z = -.38 * side * neck;
  p.armL.rotation.set(.55 - .19 * arms, 0, .10 + (.49 * side - .22) * tilt);
  p.armR.rotation.set(.55 - .19 * arms, 0, -.10 + (.49 * side + .22) * tilt);
  p.elbowL.rotation.x = .8 - (.23 + .14 * side) * arms;
  p.elbowR.rotation.x = .8 - (.23 - .14 * side) * arms;
  return tilt;
}

export function fallenDriver(car, settled) {
  const mesh = car.mesh, st = mesh.userData.carState;
  const u = st.body.material.userData.glassU;
  const side = u.uCabW.value.x > 0 ? -1 : 1;
  const x = -side * u.uCabC.value.x, y = u.uCabC.value.y, z = u.uCabB.value.w;
  const f = {
    id:'fallen:' + mesh.id, dKey:st.born.dKey, D:[...st.born.D.slice(0,3),3],
    pose:new Vector2(settled ? 1 : 0, 0), portrait:{value:null}, hits:[], materials:new Map(),
    car, mesh, st, x, y, z, side, t:settled ? FALL_TIME : 0,
    fall(driver, settled) {
      f.limited ||= !!(st.passenger || car.seats?.[1]);
      f.plan ??= chooseCollapse(car,driver,side,f.limited);
      if (settled) { f.t=FALL_TIME; f.pose.x=1; }
    },
    release(take = false) {
      occupied.delete(f);
      casualties.delete(st.body);
      casualties.delete(st.far);
      mesh.removeEventListener('removed', dispose);
      f.target?.dispose();
      for (const m of f.materials.values()) m.dispose();
      f.materials.clear();
      f.portrait.value = null;
      const body = f.body;
      f.body = f.target = f.detail = null;
      body?.group.removeFromParent();
      if (take) return body;
      body?.dispose();
    },
  };
  function dispose() { f.release(); }
  const entry=stockBodies.get(st.body);
  if (entry?.own && entry.driver===f.dKey) {
    entry.own=false;
    f.body=entry.rig.cit;
    f.body.group.removeFromParent();
    stockBodies.delete(st.body);
  }
  casualties.set(st.body,f);
  if (st.far) casualties.set(st.far,f);
  mesh.addEventListener('removed', dispose);
  occupied.add(f);
  return f;
}

// Called once per rendered frame, after vehicle physics and before shadows.
export function updateFallenDrivers(dt, camera, make, draw, prepareBody) {
  for (const f of occupied) {
    const {mesh, st, side, x, y, z} = f;
    const upright = f === st.injured;
    const moving = !upright && f.t < FALL_TIME;
    if (moving) f.t = Math.min(FALL_TIME, f.t + dt);
    if (!mesh.visible || mesh.position.distanceToSquared(camera.position) > 85 * 85) {
      if (moving) f.pose.x = slumpPose(null, f.t, side);
      continue;
    }
    if (!f.body && make && (prepareBody || st.born.P.x >= 0)) {
      f.body = make(f.dKey);
      f.drawnAt = -1;
    }
    const body = f.body;
    if (prepareBody) {
      if (moving) f.pose.x=ease(f.t/FALL_TIME);
      if (body) prepareBody(f);
      continue;
    }
    const changed = moving || f.drawnAt !== f.t || f.hits.length > 0;
    if (changed && !upright) f.pose.x = slumpPose(body, f.t, side);
    f.drawnAt = f.t;
    if (!body) continue;
    const p = st.body.worldToLocal(eye.copy(camera.position));
    const az = upright ? viewAzimuth(viewIndex(p.x-x,p.z-z-BACK+AHEAD))
      : Math.atan2(p.x - x - side * FALL_CENTRE, p.z - z);
    if (changed || f.az == null || Math.abs(az - f.az) > .045) {
      draw(f, az);
      f.az = az;
      f.pose.y = upright ? 2 : 1;
    }
    // When the door opens the real cabin replaces the view in that window.
    if (st.door && !body.group.parent) {
      mesh.userData.body.add(body.group);
      body.group.position.set(x, y - SIT_DROP, z);
    } else if (!st.door) body.group.removeFromParent();
  }
}
