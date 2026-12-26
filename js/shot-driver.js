import { Matrix4, Ray, Vector3, Box3, Sphere } from 'three';
import { AHEAD, BACK, FRAME_W, FRAME_H, seatHit, viewIndex } from './characters/seatrows.js';

const inverse = new Matrix4(), ray = new Ray(), point = new Vector3(), camera = new Vector3();
const torso = new Box3(), head = new Sphere(new Vector3(), 1);
const radii = new Vector3(.10, .12, .11);

// The plain figure in cabinSeen when the people atlas is unavailable.
// Undo the seat rake, then intersect its jacket and ellipsoidal head.
function plain(o, d, width) {
  o.z -= .2 * o.y + .2;
  d.z -= .2 * d.y;
  const w = Math.min(.19, width * .85);
  torso.min.set(-w, .03, -.10);
  torso.max.set(w, .61, .10);
  const t = ray.intersectBox(torso, point) ? point.distanceTo(o) / d.length() : Infinity;
  o.y -= .72;
  o.divide(radii);
  d.divide(radii);
  const scale = d.length();
  d.normalize();
  const h = ray.intersectSphere(head, point) ? point.distanceTo(o) / scale : Infinity;
  return h < t ? { distance:h, kind:'head' } : { distance:t, kind:'body' };
}

// cabPerson stands its portrait perpendicular to the horizontal view from
// the seat. Test that same plane and silhouette, including the space next
// to the head and between the arms. The shoulder ray tests the picture the
// camera saw, even when the shoulder is in a neighbouring view sector.
function portrait(o, d, row, eye) {
  o.z -= BACK - AHEAD;
  const r = Math.hypot(eye.x,eye.z);
  const nx = eye.x/r, nz = eye.z/r;
  const distance = -(o.x*nx + o.z*nz)/(d.x*nx + d.z*nz);
  if (!(distance > 0)) return;
  ray.at(distance,point);
  const u = (point.x*nz - point.z*nx)/FRAME_W + .5, v = point.y/FRAME_H;
  if (!(u>0 && u<1 && v>0 && v<1)) return;
  const view = viewIndex(nx,nz);
  const kind = seatHit(row,view,u,v);
  if (kind) return {distance,kind,seat:{view,u,v,head:kind==='head'}};
}

export function hasTrafficDriver(car) {
  const owner = car.ai ?? car.pursuit;
  return !!owner && owner.car===car && !owner.stolen && !owner.dead &&
    !owner.free && !car.armourModel && !car.seats?.[0] &&
    !car.owned && !car.story && !car.rescue && !car.proxy && !car.ghost &&
    !car.driver?.dead && car.mesh?.userData?.carState?.driver===undefined;
}

// Keep this out of car.seats, the reservation list for players. Only a
// confirmed hit needs a persistent actor for health, witnesses and the HUD.
export function driverOf(car) {
  return car.driver ?? {
    car, mesh:car.mesh, pid:(car.ai ?? car.pursuit).seed, hp:100, dead:false,
    casualty: car.crewIds?.[0],
    get x() { return car.x; }, get z() { return car.z; },
  };
}

export function traceDriver(car, origin, direction, entry, limit, eye = origin) {
  // A retreating paramedic is the same damageable person as on the street.
  const medic = car.rescue && car.rescueDriver;
  if (!medic && !hasTrafficDriver(car)) return;
  const state = car.mesh.userData.carState;
  if (!state || (!medic && !state.lit)) return;
  const body = state.body, u = body.material.userData.glassU;
  const seat = u.uCabC.value, row = u.uCabP.value.x;
  inverse.copy(body.matrixWorld).invert();
  const o = ray.origin.copy(origin).applyMatrix4(inverse);
  const d = ray.direction.copy(direction).transformDirection(inverse);
  const x = Math.sign(u.uCabW.value.x) * seat.x;
  o.x -= x;
  o.y -= seat.y;
  o.z -= u.uCabB.value.w;
  camera.copy(eye).applyMatrix4(inverse);
  camera.x -= x;
  camera.z -= u.uCabB.value.w + BACK - AHEAD;
  const hit = row < 0 ? plain(o,d,seat.z) : portrait(o,d,row,camera);
  if (hit && hit.distance > entry && hit.distance <= limit)
    return { ...hit, object:medic?.person ?? driverOf(car), source:medic?.source ?? (car.ai ?? car.pursuit).driverSource };
}
