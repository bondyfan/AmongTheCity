// Plan in the parked car's frame (right, rear). All destinations remain
// world points, so a shove or a change of approach can invalidate the plan.
function world(car, x, z) {
  const c = Math.cos(car.heading ?? 0), s = Math.sin(car.heading ?? 0);
  return { x: car.x + x*c + z*s, z: car.z - x*s + z*c };
}

// Segment against the car's footprint. The separating axes are the two
// sides of the rectangle and the perpendicular to the segment.
export function crossesCar(car, a, b, pad = 0) {
  const c = Math.cos(car.heading ?? 0), s = Math.sin(car.heading ?? 0);
  const x = (a.x-car.x)*c - (a.z-car.z)*s, z = (a.z-car.z)*c + (a.x-car.x)*s;
  const u = (b.x-car.x)*c - (b.z-car.z)*s, v = (b.z-car.z)*c + (b.x-car.x)*s;
  const w = (car.wid ?? 1.8)/2 + pad, l = (car.len ?? 4.4)/2 + pad;
  if (Math.abs(x+u) > 2*w+Math.abs(x-u) || Math.abs(z+v) > 2*l+Math.abs(z-v)) return false;
  return Math.abs(x*v-z*u) <= w*Math.abs(v-z) + l*Math.abs(u-x);
}

const distance = (a,b) => Math.hypot(a.x-b.x, a.z-b.z);
const CLEAR = .28;

// A shortest path around a rectangle needs at most two corners. This also
// lets an officer return to the correct door instead of crossing the bonnet.
export function aroundCar(car, from, to, blocked) {
  if (!crossesCar(car, from, to, CLEAR)) return to;
  // A collision can push the car onto an officer. Let them step clear.
  if (crossesCar(car, from, from, CLEAR)) return to;
  const w = (car.wid ?? 1.8)/2 + .44, l = (car.len ?? 4.4)/2 + .44;
  const corners = [world(car,-w,-l), world(car,w,-l), world(car,w,l), world(car,-w,l)];
  let best = Infinity, next = from;
  for (let i=0; i<4; i++) {
    const p = corners[i];
    if (crossesCar(car, from, p, CLEAR) || blocked(p.x,p.z)) continue;
    for (const j of [i, (i+1)%4, (i+3)%4]) {
      const q = corners[j];
      if (crossesCar(car, q, to, CLEAR) || blocked(q.x,q.z)) continue;
      const length = distance(from,p) + distance(p,q) + distance(q,to);
      if (length < best) {
        best = length;
        next = distance(from,p) < .06 ? q : p;
      }
    }
  }
  return next;
}

export function coverPlan(car, r, px, pz, blocked) {
  const c = Math.cos(car.heading ?? 0), s = Math.sin(car.heading ?? 0);
  const x = (px-car.x)*c - (pz-car.z)*s, z = (pz-car.z)*c + (px-car.x)*s;
  const w = (car.wid ?? 1.8)/2, l = (car.len ?? 4.4)/2;
  // Keep the assignment stable near a diagonal. The pair split towards
  // opposite edges as viewed by the player, even on a rotated vehicle.
  const side = Math.abs(x) > Math.abs(z) * (r.plan?.side ? .85 : 1.15);
  const sign = (side ? x : z) < 0 ? 1 : -1;
  // At the boot or bonnet, keep the same side as the exit door.
  const edge = (r.slot ? 1 : -1)*(side ? sign : 1);
  const width = side ? l : w, depth = side ? w : l;
  const along = (side ? -z : x)*edge, range = Math.abs(side ? x : z);
  const point = (u,v) => side ? world(car,sign*v,-edge*u) : world(car,edge*u,sign*v);
  const far = depth+.52;
  const hide = point(width*(side ? .33 : .42),far);
  // Project the near corner towards the officer. At an oblique angle,
  // round the corner a little further instead of walking out into the road.
  const slope = Math.max(0, width-along)/Math.max(.1,range-depth);
  // Clearance perpendicular to the tangent includes the pistol's lateral
  // offset and the last fraction of a step before the feet settle.
  const margin = .38*Math.hypot(1,slope);
  const out = Math.min(1,Math.max(.5,margin+(far+depth)*slope));
  // The estate's D-pillar and tailgate are still at head height here.
  // The rear partner needs the corner route from the first peek, before
  // the shot-time trace would discover the obstruction.
  const tallRear = edge < 0 && car.kind === 'octaviaCombi';
  let over = side && !tallRear && !car.armourModel && !!car.mesh?.userData?.traceCar && !r.useEdge;
  let peek = over ? point(width-.14,far) : null;
  if (!peek || blocked(peek.x,peek.z)) {
    over = false;
    peek = point(width+out, slope ? Math.min(far,(out-margin)/slope-depth) : far);
  }
  if (blocked(hide.x,hide.z) || blocked(peek.x,peek.z)) return null;
  return { side, sign, hide, peek, over, lean: edge*sign };
}

// Only at shot time. Use the same bodywork and windows as the player's
// bullets. A headless car has no mesh, so keep its whole footprint solid.
export function coverHit(car, origin, dir, limit) {
  const end = { x: origin.x+limit*dir.x, z: origin.z+limit*dir.z };
  const trace = car.mesh?.userData?.traceCar;
  if (!crossesCar(car,origin,end,trace ? .1 : 0)) return Infinity;
  if (!trace) return 0;
  return trace(car,origin,dir,limit,origin)?.distance ?? Infinity;
}

export function coverPose(b, r) {
  const p = b.parts;
  if (!p?.kneeL || !r.duck) return;
  // Lower the hips by bending both knees. Keep the ankle under the
  // supporting foot and lift alternate feet during short lateral steps.
  const k = r.duck, stride = r.speed > .1 ? Math.sin(r.walkT*4) : 0;
  const upper = -p.kneeL.position.y, lower = -p.footL.position.y;
  // Tuck the crown below the side glass at full cover. Keep the shallow
  // firing stance unchanged so the muzzle still clears the bonnet.
  const drop = k*(upper+lower)*(.55+.105*Math.max(0, (k-.5)*2));
  p.body.position.y = -drop;
  for (const side of ['L','R']) {
    const step = (side === 'L' ? 1 : -1)*stride;
    const dy = upper+lower-drop-.055*Math.max(0,step)*k;
    const bend = Math.acos(Math.max(-1,Math.min(1,(dy*dy-upper*upper-lower*lower)/(2*upper*lower))));
    const thigh = Math.atan2(lower*Math.sin(bend),upper+lower*Math.cos(bend));
    const hip = p['leg'+side], knee = p['knee'+side], foot = p['foot'+side];
    hip.rotation.x = thigh;
    hip.rotation.z = (side === 'L' ? -1 : 1)*(.13+.12*step)*k;
    knee.rotation.x = -bend;
    foot.rotation.x = bend-thigh;
  }
  p.torso.rotation.x -= .46*k;
  p.head.rotation.x += .43*k;
  p.torso.rotation.z -= r.lean;
  p.head.rotation.z += r.lean*.6;
}
