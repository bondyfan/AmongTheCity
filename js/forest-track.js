import { roadSegs } from './roadsegments.js';

// The map's d flag admits AI traffic. Forestry and farm tracks deliberately
// lack it, even where an asphalt surface was surveyed. Narrow paths keep
// their mapped width and a single worn centre.
const loose = new Set(['dirt', 'ground', 'gravel', 'grass', 'sand', 'unpaved', 'compacted']);
export function motorTrack(r) {
  return r.t === 'track' || (r.t === 'path' && r.w >= 2.4);
}

export function woodlandWay(r) {
  return r.t === 'track' || r.t === 'path' || r.t === 'bridleway' ||
    ((r.t === 'service' || r.t === 'unclassified') && loose.has(r.s));
}

// Outside the driving surface, keep room for a draining shoulder, the
// root flare and a slight steering correction. A narrow trail can still
// have trunks on either side, but none rooted on its tread.
export function trackMargin(r) {
  return motorTrack(r) ? .78 : .36;
}

// Protect the actual miter even if a different segment wins the nearest
// projection. Save only bends whose outer tip reaches past the buffer.
// Reuse the segment cache's invalidation when a streamed junction splits
// a way. Tree batches and the understory share the same bends.
const corners = new WeakMap();
export function trackCorners(r, half) {
  if (r.p.length < 3) return;
  const seg = roadSegs(r), margin = trackMargin(r);
  const cached = corners.get(seg);
  if (cached && cached.half === half && cached.margin === margin) return cached.tips;
  let tips;
  for (let i=10; i<seg.length; i+=10) {
    const den=seg[i-6]*seg[i+4];
    const dot=den ? (seg[i-8]*seg[i+2]+seg[i-7]*seg[i+3])/den : -1;
    const radius=half/Math.sqrt(Math.max(.35*.35,(1+dot)*.5));
    if (radius > half+margin) (tips ??= []).push({x:seg[i],z:seg[i+1],radius});
  }
  corners.set(seg,{half,margin,tips});
  return tips;
}

// Reserved UV band between ordinary lanes (V >= 0) and cleared airfields
// (V = -.5). U stores signed metres, V stores tread type and half width.
// Kept separate from the brook's soil and gravel attributes.
export function trackFinish(r, half) {
  if (r.br || half > 4 || r._vg || r._bays || !woodlandWay(r)) return null;
  const single = !motorTrack(r) && !r.d;
  const hard = r.s === 'asphalt';
  if ((single && hard) || (r.s && !loose.has(r.s) && !hard)) return null;
  const kind = single ? 0 : hard ? 4 : r.s === 'gravel' ? 3 : r.s === 'grass' ? 1 : 2;
  const gauge = single ? 0 : Math.min(.77, half*.61);
  const toe = r.d ? half : half + (single ? .32 : .61);
  return { kind, half, gauge, toe, shoulder: !r.d, v: -(.02 + kind*.04 + half*.005) };
}

export function trackedLayer(v) {
  return v < -.019 && v > -.21;
}

// A shallow crown between compacted wheel lines. The vehicle sampler reads
// this same section at each wheel. No random vertical steps along the grade.
export function trackRelief(half, gauge, kind, distance) {
  if (!gauge) return 0;
  const weight = distance < gauge ? distance/gauge : (half-distance)/(half-gauge);
  return -Math.max(0,weight)*(kind === 4 ? .005 : kind === 3 ? .017 : .028);
}

// Terminate just below the hillside, also on the uphill side where the
// corridor cuts the ground 5 cm below the deck. Without a fitted grade
// the whole section is relative to the terrain draped onto it later.
export function trackToeY(y, soil, x, z) {
  return soil ? Math.min(y-.062,soil.heightAt(x,z)-.012) : y-.172;
}

// A narrow walking trail should not inherit the full height of an
// adjacent embankment across less than a metre of tread.
export function pathCrownY(y, soil, x, z) {
  return soil ? Math.min(y,soil.heightAt(x,z)+.108) : y;
}

// Last six corners written by TriSink.quad, in a,b,c,a,c,d order.
function across(ln, u, v, code) {
  const i=ln.length-12;
  ln[i]=ln[i+2]=ln[i+6]=u;
  ln[i+4]=ln[i+8]=ln[i+10]=v;
  for (let k=i+1;k<ln.length;k+=2) ln[k]=code;
}

// The existing ribbon frame owns grade, trims, and miter directions. Blend
// shoulders down into the actual hillside, including the downhill side.
export function trackSection(sink, profile, fr, i, ys, terrain, red, green, blue) {
  const {half, gauge, kind, toe, v} = profile;
  const {q,per} = fr;
  const [ax,az]=q[i], [bx,bz]=q[i+1];
  const [px,pz]=per[i], [qx,qz]=per[i+1];
  const ya = gauge ? ys[i] : pathCrownY(ys[i],terrain,ax,az);
  const yb = gauge ? ys[i+1] : pathCrownY(ys[i+1],terrain,bx,bz);
  function height(x,z,y,d) {
    if (Math.abs(d)>half) return trackToeY(y,terrain,x,z);
    return y+trackRelief(half,gauge,kind,Math.abs(d));
  }
  let x0,z0,y0,x1,z1,y1,u;
  function row(d) {
    const x=ax+px*d, z=az+pz*d, X=bx+qx*d, Z=bz+qz*d;
    const y=height(x,z,ya,d), Y=height(X,Z,yb,d);
    if (u!==undefined) {
      sink.quad(x0,y0,z0,x1,y1,z1,X,Y,Z,x,y,z,red,green,blue);
      across(sink.ln,u,d,v);
    }
    x0=x; y0=y; z0=z; x1=X; y1=Y; z1=Z; u=d;
  }
  // The mapped edge is a material transition. A vertex at full height
  // there made a raised rail outside each rut. Continue straight into
  // the field instead. A single walking trail has only the centre row.
  row(-toe);
  if (gauge) row(-gauge);
  row(0);
  if (gauge) row(gauge);
  row(toe);
}

// Continue both slope segments around the exposed end. The first and last
// radii share the ribbon's vertices, even on a cross-slope. Emit the final
// heights before TriSink calculates normals.
export function trackEnd(sink, profile, fr, i, y, terrain, red, green, blue) {
  const [x,z]=fr.q[i], [px,pz]=fr.per[i], sign=i ? -1 : 1;
  const {half,gauge,kind,toe}=profile;
  if (!gauge) y=pathCrownY(y,terrain,x,z);
  const h=y+trackRelief(half,gauge,kind,gauge);
  let a,b;
  for (let k=0;k<=6;k++) {
    const c=sign*Math.cos(k*Math.PI/6), s=sign*Math.sin(k*Math.PI/6);
    const dx=px*c+pz*s, dz=pz*c-px*s;
    const u=x+dx*toe, v=z+dz*toe;
    const outer=[u,trackToeY(y,terrain,u,v),v];
    const inner=gauge ? [x+dx*gauge,h,z+dz*gauge] : outer;
    if (k) {
      sink.tri(x,y,z,...a,...inner,red,green,blue);
      if (gauge) sink.quad(...a,...b,...outer,...inner,red,green,blue);
    }
    a=inner; b=outer;
  }
}

export function trackCap(sink, start, profile, fr, i) {
  const [x,z]=fr.q[i], [px,pz]=fr.per[i];
  for (let j=start;j<sink.pos.length;j+=3) {
    const dx=sink.pos[j]-x, dz=sink.pos[j+2]-z;
    const across=dx*px+dz*pz, k=j/3*2;
    sink.ln[k]=across;
    sink.ln[k+1]=profile.v;
    if (!profile.shoulder) sink.pos[j+1]+=trackRelief(profile.half,profile.gauge,profile.kind,Math.abs(across));
  }
}

// A narrow island between wheel lines, interrupted at junctions. The
// underlying grass mask has already excluded walls, hardstanding and water.
export function centreGrowth(r,x,z,station,distance) {
  if (station<3 || station>r._len-3) return 0;
  const patch=.44+.26*Math.sin(.51*x+.77*z)+.21*Math.sin(1.81*x-.19*z)+.1*Math.sin(3.43*z-.7*x);
  const sparse=r.s==='gravel';
  const growth=patch+(r.s==='grass' ? .34 : sparse ? -.29 : 0);
  if (growth<.18 || distance>Math.min(.33,.10+growth*.27)) return 0;
  return Math.round(4+Math.min(1,growth)*(sparse ? 4 : 9));
}
