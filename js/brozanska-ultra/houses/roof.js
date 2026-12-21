import { along, CLAY, STACK, STUCCO, tint, UP, v, ZINC } from './geometry.js';
import { gutter } from './drainage.js';

// Work from the surviving mesh. A sloping face with a horizontal low edge
// gives the eave and fall. Its abutting triangle gives the end of the ridge.
function faces(g) {
  const pos = g.attributes.position, col = g.attributes.color;
  const list = [];
  for (let i=0; i<(g.index?.count ?? pos.count); i+=3) {
    const ids = [i,i+1,i+2].map(j=>g.index?.getX(j) ?? j);
    const pts = ids.map(j=>v().fromBufferAttribute(pos,j));
    const [a,b,c] = pts;
    const cross = b.clone().sub(a).cross(c.clone().sub(a));
    const area = cross.length()*.5;
    if (area<.00001) continue;
    const [lo,mid,hi] = pts.slice().sort((x,y)=>x.y-y.y);
    const color = col ? tint(0).fromBufferAttribute(col,ids[0]) : 0x746454;
    list.push({pts, lo, mid, hi, area, color, n:cross.normalize()});
  }
  return list;
}

export function readSlopes(tris, plan) {
  const slopes = [];
  for (const {n,lo,mid,hi} of tris) {
    if (n.y<=.1 || n.y>.993 || mid.y-lo.y>.005 || hi.y-lo.y<.34 || lo.y>plan.top+.02) continue;
    const out = v(n.x,0,n.z).normalize();
    const u = mid.clone().sub(lo);
    if (u.length()<1 || Math.abs(u.clone().normalize().dot(out))>.005) continue;
    const up = hi.clone().sub(lo).addScaledVector(u,-u.dot(hi.clone().sub(lo))/u.lengthSq());
    if (up.dot(out)>=0) continue;
    const reverse = u.clone().cross(up).dot(n)<0;
    const a = reverse ? mid : lo, b = reverse ? lo : mid;
    if (reverse) u.negate();
    const cols = Math.max(2,Math.round(u.length()/(plan.roof.style==='slate' ? .244 : .278)));
    const rows = Math.max(2,Math.round(up.length()/.313));
    slopes.push({a,b,u,up,out,n,cols,rows});
  }
  return slopes;
}

function stack(batch, triangles, slopes, plan) {
  const caps = triangles.filter(t => t.n.y>.99 && t.area<.42 && t.lo.y>plan.top+.25);
  if (!caps.length) return;
  const top = Math.max(...caps.map(c=>c.hi.y));
  const topFaces = caps.filter(c=>Math.abs(c.hi.y-top)<.002);
  const corners = topFaces.flatMap(c=>c.pts);
  const center = corners.reduce((p,q)=>p.add(q),v()).divideScalar(corners.length);
  const {ux,uz,vx,vz} = plan.fr;
  const u = v(ux,0,uz), w = v(vx,0,vz);
  const half = axis => Math.max(...corners.map(p=>Math.abs(axis.dot(p.clone().sub(center)))));
  const x = half(u), z = half(w);
  if (x>.7 || z>.7) return;
  const at = (i,j,h) => along(center,u,i).addScaledVector(w,j).addScaledVector(UP,h);
  batch.bar(at(-x,0,.016),at(x,0,.016),.033,z*2+.022,0x958477);
  batch.bar(at(.02-x,0,-.146),at(x-.02,0,-.146),.078,z*2-.034,0x775347,STACK);
  for (const s of [-1,1]) {
    const a = at(s*.145,0,.026);
    batch.pipe(a,along(a,UP,.07),.112,0x966d51,10);
    batch.pipe(along(a,UP,.07),along(a,UP,.101),.122,0xba8c69,10);
    batch.pipe(along(a,UP,.055),along(a,UP,.096),.094,0x312c29,10,true);
  }
  if (plan.roof.shape!=='gable' || slopes.length!==2) return;
  // Flash the stack where its four walls actually meet the pitch.
  const height = p => Math.min(...slopes.map(s=>s.a.y-
    ((p.x-s.a.x)*s.n.x+(p.z-s.a.z)*s.n.z)/s.n.y));
  const apron = [[-1,-1],[1,-1],[1,1],[-1,1]];
  for (let i=0;i<4;i++) {
    const edge = (j,d,h) => {
      const [a,b] = apron[j%4], p = at(a*(x+d),b*(z+d),0);
      p.y = height(p)+h;
      return p;
    };
    const A = edge(i,-.046,.106), B = edge(i+1,-.046,.106);
    batch.face(A,B,edge(i+1,.105,.087),edge(i,.105,.087),0x6a6862,ZINC);
    batch.face(A,B,along(B,UP,.156),along(A,UP,.156),0x858078,ZINC);
    batch.bar(along(A,UP,.16),along(B,UP,.16),.033,.036,0x5f5e56,ZINC);
  }
}

function trim(batch, s, metal, paint) {
  const {a,b,u,up,n} = s;
  for (const p of [a,b]) {
    const base = along(p,n,.018), top = base.clone().add(up);
    batch.bar(base,top,.138,.077,0x5a4435);
    batch.bar(along(base,n,.061),along(top,n,.061),.035,.112,metal?paint:0x574b45,ZINC);
    batch.pipe(along(base,n,.081),along(top,n,.081),.013,0xb7a692,5);
  }
  if (metal) {
    const count = Math.ceil(u.length()/.535);
    for (let j=1;j<count;j++) {
      const low = along(a,u,j/count);
      const high = low.clone().add(up);
      batch.bar(low,high,.076,.026,paint,ZINC);
      batch.pipe(along(low,n,.039),along(high,n,.039),.012,0x9b8e84,5);
    }
  }
}

// The roofs behind the corner turn along an irregular footprint. A full
// rectangular tile array would run across their valleys. Clip each rolled
// seam (metal) or overlapping course (tile) to the triangles of that face.
function capEdges(batch, pts, slope, paint, metal) {
  const {a,n,u,up,rows} = slope;
  const axis = (metal ? u : up).clone().normalize();
  const spacing = metal ? .54 : up.length()/rows;
  const values = pts.map(p=>p.clone().sub(a).dot(axis)/spacing);
  const at = k => {
    const cut = [];
    for (let j=0;j<3;j++) {
      const next = (j+1)%3, x = values[j], y = values[next];
      if ((x>k)!==(y>k)) cut.push(pts[j].clone().lerp(pts[next],(k-x)/(y-x)));
    }
    return cut.sort((p,q)=>p.dot(u)-q.dot(u));
  };
  const top = Math.max(...values);
  for (let k=Math.ceil(Math.min(...values)); k<top; k++) {
    const cut = at(k);
    if (cut.length!==2 || cut[0].distanceTo(cut[1])<.025) continue;
    const [p,q] = cut;
    if (metal) batch.bar(p,q,.072,.032,paint,ZINC,n);
    else {
      const c = along(p,n,.041), d = along(q,n,.041);
      batch.face(p,q,d,c,tint(paint,.46));
      const upper = at(Math.min(k+.49,top-.001));
      if (upper.length===2) batch.face(c,d,upper[1],upper[0],paint);
    }
  }
}

function ridge(batch, s, metal, paint) {
  const start = s.a.clone().add(s.up), end = s.b.clone().add(s.up);
  const n = Math.round(s.u.length()/.342);
  if (metal) return batch.pipe(start,end,.091,paint,8,true);
  for (let i=0;i<n;i++) {
    const a = start.clone().lerp(end,i/n), b = start.clone().lerp(end,(i+1)/n);
    const c = a.clone().lerp(b,.123);
    batch.pipe(a,c,.133,tint(paint,.77),10,true,CLAY);
    batch.pipe(c,b,.117,tint(paint,1.08),10,true,CLAY);
  }
}

export function dressRoof(batch, model, edges, groundAt, paint, seed) {
  const {plan, _roof} = model;
  if (!_roof) return [];
  const tris = faces(_roof.geometry);
  const slopes = readSlopes(tris,plan);
  const gable = plan.roof.shape==='gable' && slopes.length===2;
  const metal = plan.roof.style==='metal';
  const low = Math.min(...slopes.map(s=>s.a.y));
  const high = Math.max(...slopes.map(s=>s.a.y+s.up.y));
  const brick = seed!=null ? [0x925c45,0x966b59,0x886553][seed%3] : plan.id===141563563 ? 0xb9a797 : 0x9e5942;
  for (const {pts,n,hi,lo,color,area} of tris) {
    // Drop the square gutter already folded into the near roof, replacing
    // it with a curved open trough on those same eaves.
    if (gable && hi.y<low+.04 && lo.y<low+.04) continue;
    let type = 0, c = color, uv;
    if (n.y>.1 && n.y<.993 && hi.y-lo.y>.34) {
      type = metal ? ZINC : CLAY;
      c = paint;
      const slope = slopes.find(s=>s.n.dot(n)>.999);
      if (slope && !gable) capEdges(batch,pts,slope,paint,metal);
      if (slope && !metal) uv = pts.flatMap(p=>{
        const q = p.clone().sub(slope.a);
        return [q.dot(slope.u)/slope.u.lengthSq()*slope.cols,q.dot(slope.up)/slope.up.lengthSq()*slope.rows];
      });
    } else if (gable && Math.abs(n.y)<.01 && area>1 && hi.y-lo.y>.6 && hi.y<=high+.015) {
      type = STUCCO;
      uv = pts.flatMap(p=>[p.y-plan.y0,1.8]);
    } else if (hi.y>high+.08 && hi.y-lo.y>.32) {
      type = STACK;
      c = brick;
    } else if (n.y<-.01) {
      c = 0x74604e;
    }
    batch.face(...pts,null,c,type,uv);
  }
  for (const [i,s] of slopes.entries()) {
    // Both gable slopes run in opposite directions. The nearest corner of
    // the green house has its outlet above the projecting street return.
    const target = seed==null ? v(1618.75,plan.y0,-3755.06) : null;
    const near = target ? s.b.distanceToSquared(target) < s.a.distanceToSquared(target) : !!((seed+i)&1);
    gutter(batch,edges,s.a,s.b,s.out,groundAt,near);
    if (gable) {
      trim(batch,s,metal,paint);
      if (!i) ridge(batch,s,metal,paint);
    }
  }
  stack(batch,tris,slopes,plan);
  return gable && !metal ? slopes : [];
}
