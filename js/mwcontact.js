// A motorway barrier is a long, thin surface. Test the driven car once
// per physics substep against its road-facing profile, in the car's frame.
import { hullParts, pushOutPart } from './carhull.js';
import { K_MEDIAN, MEDIAN_PROFILE, RAIL_PROFILE, RAIL_BACK, STEP, STRIDE, TERMINAL_DROP } from './mwplan.js';

const parts = [];

// Offset of the actual concrete or folded steel face at contact height.
function face(profile, y) {
  for (let i = 1; i < profile.length; i++) {
    const a = profile[i - 1], b = profile[i];
    if (y <= b[1]) return a[0] + (b[0] - a[0]) * (y - a[1]) / (b[1] - a[1]);
  }
}

// Keep the rigid skin in local coordinates. The render transform trails
// driveStep, so use the current physics pose, including the road grade.
// Long edges (in particular the slab sides of buses) can span an entire
// beam without a vertex on it. Sample those edges once per shared geometry.
const skins = new WeakMap();
function skinOf(car) {
  const body = car.mesh?.userData?.hulls?.[0]?.geometry;
  const pos = body?.attributes?.position;
  if (!pos || car._tr) return null;
  let skin = skins.get(body);
  if (skin?.version === pos.version) return skin.points;
  const points = [];
  function addMesh(g, ox, oy, oz) {
    const a = g.attributes.position;
    for (let i = 0; i < a.count; i++) {
      if (oy + a.getY(i) <= 1.3) points.push(ox + a.getX(i), oy + a.getY(i), oz + a.getZ(i));
    }
    const indices = g.index?.array;
    for (let i = 0, n = indices?.length ?? a.count; i < n; i++) {
      const j = i % 3 === 2 ? i - 2 : i + 1;
      const u = indices ? indices[i] : i, v = indices ? indices[j] : j;
      const y = oy + a.getY(u), dy = a.getY(v) - a.getY(u);
      if (Math.abs(dy) < .06 || Math.min(y, y + dy) > 1.3) continue;
      const x = ox + a.getX(u), z = oz + a.getZ(u);
      const dx = a.getX(v) - a.getX(u), dz = a.getZ(v) - a.getZ(u);
      const step = .04 / Math.abs(dy);
      for (let t = step; t < 1; t += step) {
        if (y + dy*t <= 1.3) points.push(x + dx*t, y + dy*t, z + dz*t);
      }
    }
  }
  addMesh(body, 0, 0, 0);
  for (const w of car.wheels ?? []) addMesh(w.geometry, w.position.x, w.position.y, w.position.z);
  skin = { version: pos.version, points: new Float32Array(points) };
  skins.set(body, skin);
  return skin.points;
}

// The deepest contact gives the separation. A square impact may touch
// both corners equally, so use the middle of the contact span for torque.
function take(out, depth, nx, nz, dx, dz) {
  if (depth <= 0 || depth < out.depth - .001) return;
  const along = dx*nz - dz*nx;
  if (depth > out.depth + .001 || !out.depth || nx*out.nx + nz*out.nz < .999) {
    out.lo = out.hi = along;
    out.nx = nx; out.nz = nz;
    out.depth = depth;
    out.normal = dx*nx + dz*nz;
  } else {
    out.depth = Math.max(out.depth, depth);
    out.lo = Math.min(out.lo, along); out.hi = Math.max(out.hi, along);
  }
}

// A nose driving lengthwise into an exposed end meets the end shoe
// before it crosses the plane of the long face.
function shoe(car,p,run,i,tx,tz,out) {
  const {v,top,width}=run, r=width*.5;
  const y = car.y-v[i+2];
  if (y>top || y< -1.6) return;
  const x = v[i]+r*(v[i+3]+tx), z = v[i+1]+r*(v[i+4]+tz);
  const point = {x,z};
  if (!pushOutPart(point,r,p)) return;
  const dx=x-point.x, dz=z-point.z, depth=Math.hypot(dx,dz);
  if (depth>1e-6) take(out,depth,dx/depth,dz/depth,x-car.x,z-car.z);
}

function piece(car, p, run, a, out) {
  const v = run.v, b = a + STRIDE, median = run.k === K_MEDIAN;
  const x = p.x - v[a], z = p.z - v[a+1];
  const reach = p.hl + p.hw + STEP + .6;
  if (Math.abs(x) > reach || Math.abs(z) > reach) return;
  const ex = v[b] - v[a], ez = v[b+1] - v[a+1], length = Math.hypot(ex, ez);
  if (length < 1e-6) return;
  const tx = ex / length, tz = ez / length;
  const side = tx*v[a+4] - tz*v[a+3] > 0 ? 1 : -1;
  let nx = -tz*side, nz = tx*side;
  let distance = x*nx + z*nz;
  // The median has two opposing halves. Its far half has no solid back
  // extending into this lane. Choose by the body centre, so a bumper that
  // crossed the thin face during a fast substep is still held on its side.
  const back = distance < 0;
  if (back) {
    if (median) return;
    nx = -nx; nz = -nz; distance = -distance;
  }
  const u = nx*p.ch - nz*p.sh, w = nx*p.sh + nz*p.ch;
  const along = x*tx + z*tz, span = Math.abs(w)*p.hw + Math.abs(u)*p.hl + .3;
  if (along < -span || along > length + span || distance > Math.abs(u)*p.hw + Math.abs(w)*p.hl + .6) return;
  const y0 = v[a+2] - (!median && !a && (run.ends & 1) ? TERMINAL_DROP : 0);
  const y1 = v[b+2] - (!median && b + STRIDE === v.length && (run.ends & 2) ? TERMINAL_DROP : 0);
  const y = car.y - y0, slope = (y1 - y0) / length;
  const sections = run.sections;
  if (car.y > Math.max(y0, y1) + (run.top ?? 1) || car.y < Math.min(y0, y1) - 2.5) return;
  if (sections) {
    if (!a && along < 0) return shoe(car,p,run,a,tx,tz,out);
    if (b+STRIDE===v.length && along>length) return shoe(car,p,run,b,-tx,-tz,out);
  }
  const profile = median ? MEDIAN_PROFILE : RAIL_PROFILE;
  const points = skinOf(car);
  if (!points) {
    // Physics-only cars and articulated bodies use the same rounded
    // rectangles as the rest of the vehicle collision code.
    const lx = Math.abs(u) < 1e-6 ? 0 : -Math.sign(u)*(p.hw-p.rc) - u*p.rc;
    const lz = Math.abs(w) < 1e-6 ? 0 : -Math.sign(w)*(p.hl-p.rc) - w*p.rc;
    const dx = lx*p.ch + lz*p.sh, dz = lz*p.ch - lx*p.sh;
    const t = along + dx*tx + dz*tz;
    if (t >= 0 && t <= length && sections) {
      const base = y-t*slope+lx*(car._gr ?? 0)-lz*(car._gp ?? 0);
      for (const section of sections) {
        if (base > section.face.at(-1)[1] || base+1.5 < section.face[0][1]) continue;
        const offset = back ? -section.back : section.face[1][0];
        take(out, offset-distance-lx*u-lz*w, nx,nz,p.x-car.x+dx,p.z-car.z+dz);
      }
    } else if (t >= 0 && t <= length) {
      const offset = back ? RAIL_BACK : median ? profile[2][0] : profile[1][0];
      take(out, offset - distance - lx*u - lz*w, nx, nz, p.x-car.x+dx, p.z-car.z+dz);
    }
    return;
  }
  const max = sections ? run.width : back ? RAIL_BACK : median ? profile[0][0] : profile[1][0];
  const low = profile[0][1], high = profile.at(-1)[1];
  const right = tx*p.ch - tz*p.sh, aft = tx*p.sh + tz*p.ch;
  const roll = car._gr ?? 0, pitch = car._gp ?? 0;
  for (let i = 0; i < points.length; i += 3) {
    const lx = points[i], lz = points[i+2], d = distance + u*lx + w*lz;
    if (d > max) continue;
    const t = along + right*lx + aft*lz;
    if (t < -.01 || t > length + .01) continue;
    const h = y + points[i+1] + lx*roll - lz*pitch - t*slope;
    if (sections) {
      for (const section of sections) {
        if (h < section.face[0][1] || h > section.face.at(-1)[1]) continue;
        take(out,(back ? -section.back : face(section.face,h))-d,nx,nz,
          lx*p.ch + lz*p.sh, lz*p.ch - lx*p.sh);
      }
      continue;
    }
    if (h < low || h > high) continue;
    take(out, (back ? RAIL_BACK : face(profile, h)) - d, nx, nz,
      lx*p.ch + lz*p.sh, lz*p.ch - lx*p.sh);
  }
}

export function carBarrierContact(plan, car, out) {
  out.depth = 0;
  const n = hullParts(car, parts);
  for (const run of plan) {
    for (let a = 0; a + STRIDE < run.v.length; a += STRIDE) {
      for (let i = 0; i < n; i++) piece(car, parts[i], run, a, out);
    }
  }
  if (!out.depth) return false;
  const mid = (out.lo + out.hi)*.5;
  out.dx = out.normal*out.nx + mid*out.nz;
  out.dz = out.normal*out.nz - mid*out.nx;
  return true;
}
