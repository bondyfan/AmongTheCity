import { along, UP, ZINC, tint } from './geometry.js';

const zinc = 0x73787b, rim = 0xb6b8b2, iron = 0x525451;

// Project the wall's corner back to the eave. A bay can stand well proud
// of the main facade. A pipe at the roof's bounding box would miss the wall.
export function outlet(edges, a, b, outward, preferEnd) {
  const d = b.clone().sub(a), L = d.length();
  d.normalize();
  let best;
  for (const edge of edges) {
    if (edge.n.dot(outward)<.84 || edge.len<1.6) continue;
    for (const s of [.19,edge.len-.19]) {
      if (edge.door && Math.abs(edge.door.s-s)<edge.door.w/2+.38) continue;
      if (edge.panes.some(w => Math.abs(w.s-s)<w.p.hx+.16)) continue;
      if (edge.pipes.some(x => Math.abs(x-s)<1.4)) continue;
      const r = edge.at(s,0,.138).sub(a);
      const over = -r.dot(outward), t = r.dot(d);
      if (over<-.03 || over>2.45 || t<.16 || t>L-.16) continue;
      const score = (preferEnd ? L-t : t)+.36*over;
      if (!best || score<best.score) best = {edge,s,over,t,score};
    }
  }
  return best;
}

function downpipe(batch, point, edge, s, over, ground) {
  edge.pipes.push(s);
  const at = (y,d=.138) => edge.at(s,y,d);
  const top = point.y-edge.a.y;
  const knee = top-.22-Math.max(.19,over*.36);
  const line = [point,along(point,UP,-.21),at(knee),at(ground+.235),at(ground+.122,.27)];
  batch.pipe(line[0],line[1],.083,iron);
  for (let i=1;i<line.length;i++) {
    batch.pipe(line[i-1],line[i],i===4 ? .079:.064,i===4 ? iron:zinc,12);
    if (i<4) batch.pipe(along(line[i],UP,-.048),along(line[i],UP,.048),.074,i===3?iron:zinc,10);
  }
  const end = line.at(-1), dir = end.clone().sub(line.at(-2)).normalize();
  batch.pipe(along(end,dir,-.021),end,.085,rim,10);
  batch.pipe(end,along(end,dir,.001),.069,0x23221f,10,true);
  batch.pipe(at(ground+.22),at(ground+.64),.076,iron,10);
  for (let y=knee-.15; y>ground+.28;y-=1.74) {
    batch.pipe(at(y-.022),at(y+.022),.077,iron,10);
    batch.pipe(at(y-.015),at(y+.014),.079,rim,10);
    batch.pipe(at(y,0),at(y,.125),.024,iron,5);
  }
}

export function gutter(batch, edges, a, b, out, groundAt, preferEnd) {
  const L = a.distanceTo(b);
  if (L < 1.4) return;
  const start = along(a,out,.053), end = along(b,out,.053);
  const drain = outlet(edges,start,end,out,preferEnd);
  const fall = Math.min(.075,L*.004);
  const low = drain ? drain.t<L*.5 : preferEnd;
  start.y -= .032+(low?fall:0);
  end.y -= .032+(low?0:fall);
  const at = (p,k,r=.098) => {
    const angle = k*Math.PI/8;
    return along(p,out,-r*Math.cos(angle)).addScaledVector(UP,-r*Math.sin(angle));
  };
  batch.bar(along(a,out,-.086),along(b,out,-.086),.127,.106,0x59493a);
  for (let j=0;j<8;j++) {
    batch.face(at(start,j),at(end,j),at(end,j+1),at(start,j+1),tint(zinc,.78+.22*j/8),ZINC);
    for (const p of [start,end]) batch.face(p,at(p,j),at(p,j+1),null,iron,ZINC);
  }
  batch.pipe(at(start,8),at(end,8),.016,rim,6);
  for (let j=.19; j<L; j+=.83) {
    const p = start.clone().lerp(end,j/L), q = start.clone().lerp(end,(j+.032)/L);
    for (let k=0;k<8;k++) batch.face(at(p,k,.103),at(q,k,.103),at(q,k+1,.103),at(p,k+1,.103),iron,ZINC);
  }
  if (!drain) return;
  const {edge,s,over,t} = drain;
  const point = start.clone().lerp(end,t/L);
  point.y -= .067;
  downpipe(batch,point,edge,s,over,groundAt(edge.at(s,0,.22)));
}
