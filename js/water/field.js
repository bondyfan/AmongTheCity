// The same world-space samples feed the synchronous and worker meshes. No
// measurement here changes a level, a collision polygon or a bridge profile.
import * as THREE from 'three';
import { pointInPolygon, polygonArea } from '../geo.js';
import { isPooled } from '../riverpools.js';
import { axisAt, PIERS } from '../landmarks-karluv.js';
import { HALF_PIER, REACH, TIP, RIVER_END, measurePier } from '../landmarks-karluv-contact.js';
import { isOldBridgeWay } from '../landmarks-praha.js';
import { bridgeAxis, isFragnee } from '../liege/deck.js';
import { paintFlow } from '../weirs.js';

export const FLOW_REACH = 155;
const BANK = 32;
const clamp = x => Math.min(1, Math.max(0, x));

function segment(a, b) {
  const x = a[0], z = a[1], dx = b[0] - x, dz = b[1] - z;
  const len = Math.hypot(dx, dz);
  return { x, z, dx, dz, len, inv: len ? 1 / (len * len) : 0 };
}

function distanceSq(s, x, z) {
  const dx = x - s.x, dz = z - s.z;
  const t = clamp((dx * s.dx + dz * s.dz) * s.inv);
  return (dx - t * s.dx) ** 2 + (dz - t * s.dz) ** 2;
}

function edges(points, closed, near, emit) {
  for (let i = closed ? 0 : 1; i < points.length; i++) {
    const a = points[i ? i - 1 : points.length - 1], b = points[i];
    if (near(a, b)) emit(segment(a, b));
  }
}

// A long way can pass through several cells. Keep the original direction
// (OSM waterway order), including bends on the other side of a cell border.
// Test the actual centre line against this body, not its bounding box. A
// feeder touching a pond or a parallel channel should not set the lake moving.
export function channels(body, ways, near) {
  const lines = [];
  if (isPooled(body) || !ways?.length) return lines;
  const ring = body.o;
  let perimeter = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++)
    perimeter += Math.hypot(ring[i][0] - ring[j][0], ring[i][1] - ring[j][1]);
  const area = Math.abs(polygonArea(ring));
  const slender = perimeter * perimeter > 26 * area;
  const width = 2 * area / Math.max(1, perimeter);
  const wet = (x, z) => pointInPolygon(x, z, ring) && !body.i?.some(h => pointInPolygon(x, z, h));
  for (const w of ways) {
    const mappedWidth = w.w ?? 2;
    if (!w.p || (mappedWidth < 5 && (!slender || width > 22))) continue;
    if (!slender && width > 4 * mappedWidth) continue;
    edges(w.p, false, near, s => {
      // Split before probing. A single simplified OSM leg may run hundreds of metres.
      const n = Math.ceil(s.len / 48);
      for (let k = 0; k < n; k++) {
        const x = s.x + s.dx * k / n, z = s.z + s.dz * k / n;
        const dx = s.dx / n, dz = s.dz / n;
        if (!near([x,z], [x+dx,z+dz]) || !wet(x + dx*.5, z + dz*.5)) continue;
        if (!slender && (!wet(x + dx*.1, z + dz*.1) || !wet(x + dx*.9, z + dz*.9))) continue;
        lines.push(segment([x,z], [x+dx,z+dz]));
      }
    });
  }
  return lines;
}

// Estimate shelter and wake stations on mapped spans, including bridges
// owned by a neighbouring chunk. Use model stations for landmark bridges,
// approximate the generic 22 m bays otherwise. Never alter the deck geometry.
export function crossings(roads, near) {
  const spans = [], piers = [];
  let charles = false, fragnee = false;
  for (const r of roads) {
    if (!r.br || !r.p?.length || r.tunnel) continue;
    const old = isOldBridgeWay(r), liege = isFragnee(r);
    charles ||= old;
    fragnee ||= liege;
    let length = 0;
    for (let i = 1; i < r.p.length; i++)
      length += Math.hypot(r.p[i][0]-r.p[i-1][0], r.p[i][1]-r.p[i-1][1]);
    const step = length / Math.max(1, Math.round(length / 22));
    let offset = 0, station = step;
    for (let i = 1; i < r.p.length; i++) {
      const a = r.p[i-1], b = r.p[i], s = segment(a,b);
      const close = near(a,b);
      if (close) spans.push({ ...s, half: Math.max(1, (r.w || 6) * .5), old });
      while (!old && !liege && step > 0 && station <= offset + s.len && station < length - 1) {
        const u = (station - offset) / s.len;
        if (close) piers.push([s.x + s.dx*u, s.z + s.dz*u]);
        station += step;
      }
      offset += s.len;
    }
  }
  if (charles) for (const station of PIERS) {
    const p = axisAt(station);
    if (near(p,p)) piers.push(p);
  }
  if (fragnee) {
    const [x,z,nx,nz] = bridgeAxis;
    const len = Math.hypot(nx,nz);
    for (const u of [-82,-31.5,31.5,82]) piers.push([x+nz*u/len, z-nx*u/len]);
  }
  return { spans, piers };
}

// The usual eight metre triangles skip entire cutwaters. Bisect only edges
// close to a tip or a vault, making the same decision on both sides of each
// edge. Interpolate y on the original plane, including across chunk seams.
function refineBridge(g, spans, piers) {
  if (g.index || !g.attributes.normal) return;
  const src = g.attributes.position.array, out = [];
  function score(a, b) {
    const l2 = (a[0]-b[0])**2 + (a[2]-b[2])**2;
    if (l2 <= 1.44) return 0;
    const x = (a[0]+b[0])*.5, z = (a[2]+b[2])*.5;
    for (const [px,pz,dx,dz,nx,nz] of piers) {
      const u = (x-px)*dx + (z-pz)*dz;
      const v = Math.abs((x-px)*nx + (z-pz)*nz) - TIP;
      if (u*u + v*v < 11) return l2;
    }
    if (l2 > 10) for (const s of spans)
      if (s.old && distanceSq(s,x,z) < 121) return l2;
    return 0;
  }
  function split(a, b, c, depth) {
    const ab = score(a,b), bc = score(b,c), ca = score(c,a);
    if (!(ab || bc || ca) || depth >= 10) {
      out.push(...a, ...b, ...c);
      return;
    }
    if (bc > ab && bc >= ca) [a,b,c] = [b,c,a];
    else if (ca > ab && ca > bc) [a,b,c] = [c,a,b];
    const m = [(a[0]+b[0])*.5, (a[1]+b[1])*.5, (a[2]+b[2])*.5];
    split(a,m,c,depth+1);
    split(m,b,c,depth+1);
  }
  for (let i=0; i<src.length; i+=9)
    split(src.subarray(i,i+3),src.subarray(i+3,i+6),src.subarray(i+6,i+9),0);
  if (out.length === src.length) return;
  g.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  g.deleteAttribute('normal');
  g.computeVertexNormals();
}

// Sampled once per water vertex during chunk construction. uv1 stores
// distance from a real shore and wake strength. surf is the codec's spare
// unnormalised byte on water. Use it for overhead shelter.
export function paintSurface(g, f, ways, roads, cx, cz, size, stream = null) {
  const near = radius => (a, b) => Math.min(a[0],b[0]) <= cx + size + radius &&
    Math.max(a[0],b[0]) >= cx - radius && Math.min(a[1],b[1]) <= cz + size + radius &&
    Math.max(a[1],b[1]) >= cz - radius;
  const banks = [], islands = [];
  const lines = [];
  if (stream) {
    edges(stream.p, false, near(BANK), s => lines.push(s));
  } else {
    edges(f.o, true, near(BANK), s => banks.push(s));
    for (const h of f.i ?? []) edges(h, true, near(BANK), s => islands.push(s));
    lines.push(...channels(f, ways, near(FLOW_REACH)));
  }
  const { spans, piers } = crossings(roads, near(BANK));
  // Only the Charles Bridge entries carry a tangent and a transverse axis.
  const pointed = piers.filter(p => p.length === 6);
  if (pointed.length) {
    refineBridge(g, spans, pointed);
    const bridgeWays = roads.filter(r => r.br && r.p?.length && isOldBridgeWay(r));
    for (const station of PIERS) {
      if (station >= RIVER_END) break;
      const p = axisAt(station);
      if (p[0]>=cx && p[0]<cx+size && p[1]>=cz && p[1]<cz+size)
        measurePier(bridgeWays, station, p, g);
    }
  }
  const { position, color } = paintFlow(g, f).attributes;
  const uv = new Float32Array(position.count * 2), cover = new Float32Array(position.count);
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i), z = position.getZ(i);
    let shore = BANK*BANK, island = BANK*BANK;
    for (const s of banks) shore = Math.min(shore, distanceSq(s,x,z));
    for (const s of islands) island = Math.min(island, distanceSq(s,x,z));
    let distance = Math.sqrt(Math.min(shore, island));
    let fx = color.getX(i)*2-1, fz = color.getY(i)*2-1;
    if (lines.length) {
      let best = FLOW_REACH ** 2, dx = 0, dz = 0;
      for (const s of lines) {
        const d = distanceSq(s,x,z);
        if (d >= FLOW_REACH ** 2) continue;
        best = Math.min(best,d);
        const w = (1 - d / FLOW_REACH ** 2) ** 2 / ((36 + d) ** 1.5);
        dx += s.dx*w; dz += s.dz*w;
      }
      if (stream) distance = Math.max(0, (stream.w || 2)*.5 - Math.sqrt(best));
      const len = Math.hypot(dx,dz);
      if (len > 1e-10) { fx = dx/len; fz = dz/len; }
    }
    let shadow = 0, wake = clamp(1 - Math.sqrt(island) / 9), contact = BANK, shelter = 0;
    for (const s of spans) {
      const d = Math.sqrt(distanceSq(s,x,z));
      if (s.old) {
        const k = clamp((s.half + 5.5 - d) / 7);
        shelter = Math.max(shelter,k);
        shadow = Math.max(shadow, k*k*(3-2*k));
      } else shadow = Math.max(shadow, clamp((s.half + 4 - d) / 6));
    }
    for (const [px,pz,dx,dz,nx,nz] of piers) {
      if (nx != null) {
        const u = (x-px)*dx + (z-pz)*dz, v = (x-px)*nx + (z-pz)*nz;
        if (Math.abs(u)>10 || Math.abs(v)>22) continue;
        // Beyond the nose the nearest point is the tip itself, not the
        // continuation of either diagonal face out into the river.
        const beyond = Math.abs(v)-TIP;
        const edge = beyond*REACH > Math.abs(u)*HALF_PIER ? Math.hypot(u,beyond)
          : Math.max(Math.abs(u)-HALF_PIER, (Math.abs(u)*REACH + beyond*HALF_PIER) / Math.hypot(HALF_PIER,REACH));
        shadow = Math.max(shadow, clamp(1-edge/3.2)**2);
        contact = Math.min(contact, Math.max(0,edge));
        if (fx*fx + fz*fz < .001) continue;
        // Project from the actual nose, even where current and bridge are
        // oblique. Water parts at the upstream nose and rejoins in the lee.
        const sign = fx*nx + fz*nz >= 0 ? 1 : -1;
        const side = v*sign >= 0 ? 1 : -1;
        const rx = x-px - sign*side*TIP*nx, rz = z-pz - sign*side*TIP*nz;
        const along = rx*fx + rz*fz, across = Math.abs(rz*fx - rx*fz);
        const tip = side > 0
          ? clamp(1-Math.max(0,along)/10)*clamp(1+along/2)*clamp(1-across/(1.6+.15*Math.max(0,along)))
          : clamp(1-Math.abs(along)/3)*clamp(1-Math.abs(across-.72*Math.max(0,along))/1.85);
        wake = Math.max(wake, tip, .52*clamp(1-Math.abs(edge)/1.6));
        continue;
      }
      const a = (x-px)*fx + (z-pz)*fz, b = (z-pz)*fx - (x-px)*fz;
      if (a > -5 && a < 25)
        wake = Math.max(wake, clamp((a+5)/5) * clamp(1-a/25) * clamp(1-Math.abs(b)/(5+.12*a)));
    }
    const speed = (.28 + .72*clamp(distance / (stream ? 2 : 10))) * (1 - .34*wake);
    color.setXY(i, .5 + .5*fx*speed, .5 + .5*fz*speed);
    // In the lee of the arch, the sky and the wind reach less open water.
    // Shorten the shader's optical distance here, after computing velocity
    // from the real banks. Keep the wave and sky response continuous at
    // the two mouths, even when a reflected ray misses the soffit.
    if (shelter > 0) {
      const open = 1 - shelter;
      distance = Math.min(distance, .34 + open + BANK * open**5);
    }
    // Close to a cutwater the stone is the nearest shore.
    if (contact < 4) {
      const t = clamp((contact-1.25)/2.75);
      distance = Math.min(distance, contact + (distance-contact)*t*t*(3-2*t));
    }
    uv[2*i] = clamp(distance / BANK);
    uv[2*i+1] = wake;
    cover[i] = Math.round(255*shadow);
  }
  g.setAttribute('uv1', new THREE.BufferAttribute(uv, 2));
  g.setAttribute('surf', new THREE.BufferAttribute(cover, 1));
  return g;
}
