import { alongRoad, near } from '../../plot-site.js';
import { nearestOnWay, pointOn } from '../../corridorgeom.js';

const TRAILS = new Set(['footway', 'path', 'steps', 'pedestrian', 'track', 'cycleway', 'bridleway']);
const MOVE = 3.6;
const SPACE = { shelter: 2.6, picnic: 2, bench: 1.65, bikerack: 2, locker: 2.2, billboard: 3.6 };

// Keep the surveyed junction even if the pole itself has to move to its verge.
// A nearby parallel walk or an elevated crossing isn't another branch.
function branches(trails, first) {
  const { road, foot } = first;
  let x = foot.x, z = foot.z, best = 3;
  function junctions(a, b) {
    for (const [px, pz] of a.p) {
      const d = Math.hypot(px - foot.x, pz - foot.z);
      if (d < best && near(b, px, pz, .45)) {
        x = px; z = pz; best = d;
      }
    }
  }
  // At a T only the spur necessarily has a vertex on the through path.
  for (const other of trails) if (other.road !== road) {
    junctions(other.road, road);
    junctions(road, other.road);
  }
  const arms = [];
  for (const { road } of trails) {
    const { d, s } = nearestOnWay(road, x, z);
    if (d > .45) continue;
    const q = pointOn(road, s);
    for (const step of [-5, 5]) {
      // Sample along the actual line. At a dead end the clamped point
      // coincides with q, so no opposite arrow is invented.
      const p = pointOn(road, s + step);
      const dx = p.x - q.x, dz = p.z - q.z;
      if (Math.hypot(dx, dz) < 1.25) continue;
      const yaw = Math.atan2(-dz, dx); // local +u points down the trail
      if (arms.every(a => Math.cos(a - yaw) < .89)) arms.push(yaw);
      if (arms.length === 4) return arms;
    }
  }
  return arms;
}

function obstacles(cell, f, x, z) {
  const keep = [];
  function add(feature, pad) {
    if (near(feature, x, z, pad + MOVE)) keep.push({ feature, pad });
  }
  for (const item of cell?.furniture ?? []) {
    if (item !== f && item.p && (item._id == null || item._id !== f?._id))
      add(item, SPACE[item.k] ?? .95);
  }
  for (const tree of cell?.trees ?? []) add(tree, 1.1);
  for (const sign of cell?.signs ?? []) add(sign, 1.15);
  for (const b of cell?.buildings ?? []) add(b, .84);
  for (const b of cell?.barriers ?? []) add(b, .48);
  for (const w of cell?.water ?? []) add(w, .4);
  for (const b of cell?.brooks ?? []) add(b, b.w/2+.5);
  for (const r of cell?.rails ?? []) if (!r.br) add(r, 2.45);
  return keep;
}

export function site(x, y, z, h, f, cell, terrain) {
  if (f?.meta?.indoor === 'yes') return null;
  const roads = [], trails = [], walks = [];
  for (const road of cell?.roads ?? []) {
    if (!road.p || road.p.length < 2 || road.br || road.tun || road.tunnel ||
        !near(road, x, z, (road.w ?? 6) / 2 + MOVE + 5)) continue;
    const foot = alongRoad(road, x, z);
    if (!foot) continue;
    const path = TRAILS.has(road.t);
    const entry = { road, foot, margin: path && !road.d && road.t !== 'track' ? .34 : .83 };
    roads.push(entry);
    if (path && !road.d && foot.dist <= 7) trails.push(entry);
    // At village crossings a mapped shared street or a rendered residential
    // pavement may be the only pedestrian connection. Exclude driveways.
    else if (foot.dist <= 6 && (road.t === 'living_street' ||
             (road.t === 'residential' && foot.walk))) walks.push(entry);
  }
  if (!trails.length) trails.push(...walks);
  trails.sort((a, b) => a.foot.dist - b.foot.dist);
  const blocked = obstacles(cell, f, x, z);
  function place(px, pz) {
    for (const { road, margin } of roads) {
      if (alongRoad(road, px, pz).gap < margin) return null;
    }
    for (const { feature, pad } of blocked) if (near(feature, px, pz, pad)) return null;
    const py = px === x && pz === z ? y : terrain?.heightAt?.(px, pz) ?? y;
    if (!Number.isFinite(py) || Math.abs(py - y) > 1.1) return null;
    // OSM direction or the caller's facing concerns the plaque only.
    const first = trails.find(({ road, foot }) => {
      if (Math.hypot(px-foot.x, pz-foot.z) > 7) return false;
      // Do not turn a plaque towards a trail on the far side of traffic.
      for (const { road: other } of roads) {
        if (other === road || !other.d) continue;
        const half = (other.w ?? 6) / 2;
        if (near(other, (px+foot.x)/2, (pz+foot.z)/2, half) ||
            near(other, (3*px+foot.x)/4, (3*pz+foot.z)/4, half)) return false;
      }
      return true;
    });
    const q = first && alongRoad(first.road, px, pz);
    const facing = q && f?.a == null ? Math.atan2(q.x - px, q.z - pz) : h;
    return { x: px, y: py, z: pz, h: facing, arms: first ? branches(trails, first) : [] };
  }

  const original = place(x, z);
  if (original) return original;
  // Some nodes sit right on the shared centreline. Search the near shoulder
  // first, then both sides of the junction. Never relocate across a street.
  const q = trails[0]?.foot;
  const toward = q ? (q.dist > .01 ? Math.atan2(q.x - x, q.z - z) : Math.atan2(-q.uz, q.ux)) : h;
  for (const radius of [.48, .92, 1.35, 1.8, 2.2, 2.85, MOVE]) {
    for (let i = 0; i < 16; i++) {
      const a = toward + (i % 2 ? i + 1 : -i) * Math.PI / 16;
      const found = place(x - Math.sin(a) * radius, z - Math.cos(a) * radius);
      if (found) return found;
    }
  }
  return null;
}
