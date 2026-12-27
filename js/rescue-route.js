// Plan on the live traffic graph, including one-way streets. Walk incoming
// edges backwards from the pavement so the dispatched vehicle can actually
// reach the patient. The outgoing trip follows a separate forward search.
function usable(e) {
  return e?.len>0 && !e.closed && !e.blocked && !e.road?.closed && !e.road?.blocked;
}

// A twin at a single graph vertex provides no turning radius. Keep the
// direction constraint when a transport starts a new search at a tile edge.
export function canFollow(e,next) {
  return usable(next) && (!e || (next!==e.twin && !(e.ldx*next.fdx+e.ldz*next.fdz<-.55)));
}

function project(e, x, z) {
  let d = Infinity, s = 0;
  for (let i = 1; i < e.pts.length; i++) {
    const [ax, az] = e.pts[i-1], [bx, bz] = e.pts[i];
    const u = bx-ax, v = bz-az;
    const t = Math.max(0, Math.min(1, ((x-ax)*u + (z-az)*v) / (u*u + v*v || 1)));
    const r = Math.hypot(ax+t*u-x, az+t*v-z);
    if (r < d) { d = r; s = e.cum[i-1] + t*(e.cum[i]-e.cum[i-1]); }
  }
  return { e, s, d };
}

function straightLine(e,s,p) {
  let i=1;
  while (i<e.pts.length-1 && s>e.cum[i]) i++;
  const [ax,az]=e.pts[i-1], [bx,bz]=e.pts[i];
  const k = (s-e.cum[i-1]) / (e.cum[i]-e.cum[i-1] || 1);
  return Math.hypot(ax+(bx-ax)*k-p.x,az+(bz-az)*k-p.z);
}

export function approach(traffic, p, attempt = 0, avoid = null, distance = 175) {
  const close = [], seen = new Set();
  const offer = e => {
    if (!usable(e) || seen.has(e)) return;
    seen.add(e);
    const q = project(e,p.x,p.z);
    if (q.d <= 105) close.push(q);
  };
  if (traffic.edgesNear) traffic.edgesNear(p.x,p.z,offer);
  else traffic.edges?.forEach(offer);
  close.sort((a,b) => a.d - b.d);
  let best = null, score = Infinity;
  for (const q of close.slice(0,12)) {
    const frontier = [{ e:q.e, back:null, length:q.s, end:q.s }], visited = new Set();
    for (let i=0; i<frontier.length && i<96; i++) {
      const r = frontier[i], e = r.e;
      if (visited.has(e) || avoid?.has(e)) continue;
      visited.add(e);
      if (r.length > 45) {
        const s = Math.min(r.end,Math.max(1, r.length-distance));
        const radius = r.length-s;
        const cost = q.d*5 + (distance-radius) + Math.max(0,distance-50-straightLine(e,s,p))*1.6 + (e.speed < 8 ? 12 : 0)
          + (attempt%2 && q.e.offSign === 1 ? 18 : 0);
        if (cost < score) {
          score = cost;
          const path = [];
          for (let n=r.back; n; n=n.back) path.push(n.e);
          best = { e, s, path, length:radius, walk:q.d };
        }
      }
      if (r.length >= distance) continue;
      for (const a of e.a?.inn ?? []) {
        if (a === e.twin || !usable(a) || !canFollow(a,e) || visited.has(a)) continue;
        frontier.push({ e:a, back:r, length:r.length+a.len, end:a.len });
      }
    }
    if (best && score <= q.d*5) break;
  }
  return best;
}

// Incremental A*. Keep work bounded per simulation step even on a long
// cross-country trip. Replan at the streaming frontier if followed by a player.
export function* hospitalRoute(start, x, z, incoming=null) {
  const costs = new Map(), prev = new Map(), open = [];
  let nearest = start, dist = Infinity;
  function add(node, g, via) {
    if (g >= (costs.get(node) ?? Infinity)) return;
    const d = Math.hypot(node.x-x, node.z-z);
    if (d < dist) { nearest = node; dist = d; }
    costs.set(node,g);
    if (via) prev.set(node,via);
    const f = g + 1.15*d;
    let lo = 0, hi = open.length;
    while (lo < hi) {
      const i = (lo+hi)>>1;
      if (open[i].f > f) lo = i+1; else hi = i;
    }
    open.splice(lo,0,{node,f,g});
  }
  add(start,0,null);
  for (let i=0; open.length && dist>26 && i<5500; i++) {
    if (i && i%64 === 0) yield;
    const {node,g} = open.pop();
    if (g !== costs.get(node)) continue;
    for (const e of node.out ?? []) {
      if (canFollow(prev.get(node) ?? incoming,e)) add(e.b,g + e.len*(e.speed < 7 ? 1.6 : 1),e);
    }
  }
  const path = [];
  let length = 0;
  for (let e = prev.get(nearest); e; e = prev.get(e.a)) {
    path.push(e);
    length += e.len;
  }
  return { path:path.reverse(), length, dist };
}
