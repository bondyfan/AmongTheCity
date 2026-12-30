// Map signals are observations, often just one per crossing, sometimes several
// along one lane. Resolve them against the directed graph before making poles.
import { projectEdge } from './roadlaw.js';

const MAIN = /^(trunk|primary|secondary|tertiary)$/;
const ARTERIAL = /^(trunk|primary|secondary)$/;
const byPosition = (a, b) => a.x - b.x || a.z - b.z;
const byEdge = (a, b) => a.eid - b.eid || byPosition(a.a, b.a) || byPosition(a.b, b.b);
const street = e => !e.road.rb && !/^(service|track|motorway)$/.test(e.road.t);
const dot = (a, b) => a.ldx * b.fdx + a.ldz * b.fdz;

// Each physical arm once. Keep its travel direction on one-way roads so we
// can recognise opposing carriageways even when both ways are anonymous.
function arms(n) {
  const a = [];
  for (const e of n.inn) if (street(e)) a.push({e, x:e.ldx, z:e.ldz});
  for (const e of n.out) if (!e.twin && street(e)) a.push({e, x:e.fdx, z:e.fdz});
  return a;
}

function crossing(n, synthetic) {
  if (n.deg < 3 || !n.inn.length || !n.out.length) return false;
  const a = arms(n);
  if (a.length < 3) return false;
  if (synthetic && (n.out.some(e => e.road.rb) || n.inn.some(e => e.road.rb))) return false;
  for (let i = 0; i < a.length; i++) for (let k = i + 1; k < a.length; k++) {
    const u = a[i], v = a[k], r = u.e.road, s = v.e.road;
    if (r === s || Math.abs(u.x*v.x + u.z*v.z) > .65) continue;
    if (!synthetic || (MAIN.test(r.t) && MAIN.test(s.t) && (ARTERIAL.test(r.t) || ARTERIAL.test(s.t)))) return true;
  }
  return false;
}

// Follow a median across a map seam or change of width. A corner or a
// third drivable arm ends the search, even on a very short block.
function acrossMedian(link, n) {
  if (link.len > 32 || !street(link)) return null;
  const path = [link];
  let length = link.len, other = link.a === n ? link.b : link.a;
  while (path.length < 5) {
    // A service access in the median is not a separate cross street.
    const connected = arms(other);
    if (connected.length !== 2) break;
    const last = path[path.length-1];
    const next = connected.find(a=>a.e!==last && a.e!==last.twin);
    if (!next || Math.abs(next.x*link.fdx + next.z*link.fdz) < .85) return null;
    length += next.e.len;
    if (length > 32) return null;
    path.push(next.e);
    other = next.e.a === other ? next.e.b : next.e.a;
  }
  if (other === n || !crossing(other, false)) return null;
  const left = arms(n), right = arms(other);
  if (!sameCrossing(link,length,left,right)) return null;
  return {other,path};
}

function sameCrossing(link, length, left, right) {
  // An approach split into turn lanes can also be mapped as two nodes.
  // The split has only one inlet, unlike two streets crossing in succession.
  if (!link.twin && length <= 22 && link.a.inn.length === 1 &&
      link.a.out.length > 1 && link.a.inn[0].oneway && dot(link.a.inn[0],link) > .75) return true;
  // A short island between the end of a slip lane and the through road.
  if (length < 8 && [...left,...right].some(a=>a.e.oneway && /_link$/.test(a.e.road.t))) return true;
  for (const a of left) {
    if (Math.abs(a.x*link.fdx + a.z*link.fdz) > .65) continue;
    for (const b of right) {
      if (Math.abs(b.x*link.fdx + b.z*link.fdz) > .75) continue;
      const r = a.e.road, s = b.e.road;
      if (r.n && s.n && r.n !== s.n) continue;
      const parallel = a.x*b.x + a.z*b.z;
      if (!a.e.twin && !b.e.twin && parallel < -.8 &&
          (r.t === s.t || (MAIN.test(r.t) && MAIN.test(s.t)))) return true;
      // Offset halves of the same named street or a split turn lane.
      // Leave two complete two-way intersections independent.
      if (length <= 24 && r.n && r.n === s.n && r.n !== link.road.n &&
          (a.e.oneway || b.e.oneway ? Math.abs(parallel) > .7 :
            parallel < -.7 && (left.length === 3 || right.length === 3))) return true;
    }
  }
  return false;
}

function junction(seed, boxes) {
  if (boxes.has(seed)) return boxes.get(seed);
  const box = {nodes:[seed], internal:new Set(), marks:new Map(), x:0, z:0};
  boxes.set(seed, box);
  for (const n of box.nodes) {
    for (const e of [...n.inn, ...n.out].sort(byEdge)) {
      if (box.internal.has(e)) continue;
      const link = acrossMedian(e,n);
      if (!link || (boxes.has(link.other) && boxes.get(link.other) !== box)) continue;
      const {other,path} = link;
      // Bound the whole box, including chains of offset, divided streets.
      if (box.nodes.some(m => (m.x-other.x)**2 + (m.z-other.z)**2 > 48**2)) continue;
      for (const arm of path) {
        box.internal.add(arm);
        if (arm.twin) box.internal.add(arm.twin);
      }
      if (boxes.has(other)) continue;
      boxes.set(other, box);
      box.nodes.push(other);
    }
  }
  box.nodes.sort(byPosition);
  for (const n of box.nodes) { box.x += n.x; box.z += n.z; }
  box.x /= box.nodes.length;
  box.z /= box.nodes.length;
  return box;
}

function snap(grid, x, z) {
  let best = null, d = Infinity, s = 0;
  const p = {};
  grid.near(x, z, e => {
    if (!street(e) || e.offSign < 0) return;
    projectEdge(e, x, z, p);
    if (p.d > (e.road.w ?? 6)*.5 + 1 || p.d > d || (best && p.d === d && byEdge(e, best) >= 0)) return;
    // The projected length is a double, but each direction stores a
    // different Float32 cumulative length. Keep endpoints on the edge.
    best = e; d = p.d; s = Math.min(e.len,p.s);
  });
  return best && {e:best, s};
}

// Follow a through road over way boundaries, never across another crossing.
function ahead(e, back) {
  for (let i = 0; i < 6 && back <= 38; i++) {
    if (crossing(e.b, false)) return {n:e.b, back};
    const next = e.b.out.filter(o => o !== e.twin && street(o) && dot(e,o) > .8);
    if (!next.length) break;
    if (next.length > 1) next.sort((a,b) => dot(e,b)-dot(e,a) || byEdge(a,b));
    e = next[0];
    back += e.len;
  }
  return null;
}

function locate(mark, boxes, isolated) {
  const {e, s} = mark.snap;
  const f = ahead(e, e.len-s), r = e.twin && ahead(e.twin, s);
  const reverse = r && (!f || r.back < f.back);
  const hit = reverse ? r : f;
  if (s < 2 && !e.twin && crossing(e.a, false)) {
    junction(e.a, boxes).mapped = true;
  } else if (hit) {
    const box = junction(hit.n, boxes);
    const edge = reverse ? e.twin : e;
    box.marks.set(edge, Math.min(box.marks.get(edge) ?? Infinity, edge.len, reverse ? e.len-s : s));
  } else {
    // A standalone pedestrian crossing has no junction node. The same
    // surveyed point controls both directions of this carriageway only.
    let box = isolated.get(e);
    if (!box) isolated.set(e, box = {x:mark.x, z:mark.z, nodes:[], marks:new Map()});
    box.marks.set(e, Math.min(box.marks.get(e) ?? Infinity, s));
    if (e.twin) box.marks.set(e.twin, Math.min(box.marks.get(e.twin) ?? Infinity, e.len-s));
  }
}

function approaches(box) {
  const entries = [];
  if (!box.nodes.length) {
    for (const [e,s] of box.marks) if (e.len >= 8) entries.push({e, line:Math.max(4, Math.min(s,e.len-1))});
    return entries;
  }
  for (const n of box.nodes) for (const edge of n.inn) {
    if (!street(edge) || box.internal.has(edge) || box.nodes.includes(edge.a)) continue;
    let e = edge, back = 0, choice;
    for (let i = 0; i < 6 && back <= 38; i++) {
      const s = box.marks.get(e);
      if (s >= 5 && e.len-s+back >= 6) { choice = {e, line:s}; break; }
      // The stop line can sit just upstream of a speed-limit or width
      // change. Keep the synthetic position only as a fallback.
      if (!choice && e.len >= 12)
        choice = {e, line:e.len - Math.min(Math.max(6,12-back), e.len*.45)};
      if ((choice && !box.marks.size) || e.len+back > 38 || crossing(e.a, false)) break;
      const prev = e.a.inn.filter(o => o !== e.twin && street(o) && dot(o,e) > .8);
      if (prev.length !== 1 || box.nodes.includes(prev[0].a)) break;
      back += e.len;
      e = prev[0];
    }
    if (choice) entries.push(choice);
  }
  return entries;
}

// Two marks on opposite sides of a way boundary can describe the same
// crossing. Only follow the actual lane. A nearby full junction with its
// own cross street keeps its line, however short the block between them.
function trimRepeats(owners) {
  for (const [e,box] of owners) {
    const visit = (edge, remaining, depth) => {
      if (remaining <= 0 || depth > 5) return;
      for (const o of edge.b.out) {
        if (o === e || o === edge.twin || dot(edge,o) < .75) continue;
        const other = owners.get(o);
        if (other && other.lines.get(o) < remaining) {
          if (other === box || !other.nodes.length) other.lines.delete(o);
          else if (!box.nodes.length) box.lines.delete(e);
          if (other !== box && !box.nodes.length && !other.nodes.length) {
            // The reverse direction can live on the other way. Transfer its
            // remaining entrance to the same clock before trimming that side.
            for (const [arm,s] of other.lines) {
              owners.set(arm,box);
              box.lines.set(arm,s);
            }
            other.lines.clear();
          }
        } else if (o.len < remaining) visit(o, remaining-o.len, depth+1);
      }
    };
    const line = box.lines.get(e);
    if (line != null) visit(e,24 - (e.len-line),0);
  }
}

// Choose the arm that keeps the other directions farthest from the 45°
// phase boundary. A diagonal street or a fork should not change phases
// just because the opposite arm curves a little.
function phaseAxis(lines) {
  let best = -1, axis;
  for (const {ldx:x,ldz:z} of lines.keys()) {
    let margin = Infinity;
    for (const e of lines.keys()) {
      const along = Math.abs(x*e.ldx + z*e.ldz), across = Math.abs(x*e.ldz - z*e.ldx);
      margin = Math.min(margin,Math.abs(along-across));
    }
    if (margin <= best) continue;
    best = margin;
    axis = Math.abs(z) >= Math.abs(x) ? {ax:x,az:z} : {ax:-z,az:x};
  }
  return axis;
}

export function signalBucket(j, dx, dz) {
  // Both directions of a standalone pedestrian crossing stop together,
  // even when a bend farther along the street changes its end tangent.
  if (j.standalone) return 0;
  return Math.abs(j.ax*dx + j.az*dz) >= Math.abs(j.ax*dz - j.az*dx) ? 0 : 1;
}

export class SignalPlan {
  constructor(surveyOnly, cellSize) {
    this.surveyOnly = surveyOnly;
    this.cellSize = cellSize;
    this.dirty = new Set();
    this.points = new Map();
    this.synthetic = new Set();
  }

  add(points) {
    for (const p of points) {
      const x = p[0], z = p[1], key = x+','+z;
      if (this.points.has(key)) continue;
      const i = Math.floor(x/this.cellSize), k = Math.floor(z/this.cellSize);
      const cells = [];
      for (let a=i-1; a<=i+1; a++) for (let b=k-1; b<=k+1; b++) cells.push(a+','+b);
      this.points.set(key, {x,z,cells});
    }
  }

  remove(tile) {
    for (const p of tile.signals ?? []) this.points.delete(p[0]+','+p[1]);
    if (tile.rect && !tile.signals) {
      const [x0,z0,x1,z1] = tile.rect;
      for (const [k,p] of this.points)
        if (p.x>=x0 && p.x<x1 && p.z>=z0 && p.z<z1) this.points.delete(k);
    }
  }

  changed(nodes) {
    if (this.surveyOnly) return;
    for (const n of nodes) {
      if (crossing(n, true)) this.synthetic.add(n);
      else this.synthetic.delete(n);
    }
  }

  *resolve(grid) {
    const boxes = new Map(), isolated = new Map();
    for (const mark of [...this.points.values()].sort(byPosition)) {
      // Re-project only around changed graph cells, including a recut on
      // either side of a tile border. Connectivity can still change ahead.
      if (mark.snap === undefined || mark.cells.some(k=>this.dirty.has(k)))
        mark.snap = snap(grid, mark.x, mark.z);
      if (mark.snap) locate(mark, boxes, isolated);
    }
    this.dirty.clear();
    for (const n of [...this.synthetic].sort(byPosition)) junction(n, boxes);

    const claimed = new Map(), plans = new Set([...boxes.values(), ...isolated.values()]);
    for (const box of plans) {
      const entries = approaches(box).sort((a,b) => byEdge(a.e,b.e));
      const lines = new Map();
      for (const {e,line} of entries) if (!claimed.has(e) && !lines.has(e)) lines.set(e,line);
      if (!lines.size || (lines.size < 2 && !box.marks.size && !box.mapped)) continue;
      box.lines = lines;
      for (const e of lines.keys()) claimed.set(e,box);
    }
    trimRepeats(claimed);
    for (const {x,z,lines,nodes} of plans) {
      if (!lines?.size) continue;
      yield {x, z, lines, standalone:!nodes.length, ...phaseAxis(lines)};
    }
  }
}
