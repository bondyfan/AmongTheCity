import { routePath } from '../tiledata.js';
import { indexPath, projectOnPath } from '../realines.js';

// DPMP service from 13 Dec 2026. Relation 3839845 calls at stand 1
// towards Zimní stadion. Its stored call still points to stand 3, 49 m
// farther along the same carriageway. Only correct that stale record.
export function correctPlatform(file,route,calls) {
  if (route.id!==3839845 || String(route.ref)!=='16') return;
  const i=calls.findIndex(c=>c.px===963.9 && c.pz===-686.1);
  if (i<1 || calls[i+1]?.n!=='Zimní stadion') return;
  const c=calls[i], px=974.5, pz=-638.1;
  const path=indexPath(routePath(file,route).pts);
  const hit=projectOnPath(path,px,pz,Math.max(calls[i-1].d+12,c.d-80),c.d,{});
  if (hit.d<8) Object.assign(c,{px,pz,d:hit.a});
}
