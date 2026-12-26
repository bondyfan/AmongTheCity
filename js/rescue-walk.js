// Plan once at the start of a walk, never in the actor animation loop.
// Work in a small neighbourhood of the two ends, with clearance for a litter.
export function footPath(service, from, to, clearance=.29, strict=false) {
  const d = Math.hypot(to.x-from.x,to.z-from.z);
  if (d<.5 && !strict) return [to];
  const world = service.traffic?.world, obstacles = [];
  const minX = Math.min(from.x,to.x)-6, minZ = Math.min(from.z,to.z)-6;
  const maxX = Math.max(from.x,to.x)+6, maxZ = Math.max(from.z,to.z)+6;
  for (const car of service.vehicles.cars ?? service.cars) {
    if (car.x<minX || car.x>maxX || car.z<minZ || car.z>maxZ || Math.abs(car.speed)>1) continue;
    if (Math.abs(car.y-service.peds.groundAt(car.x,car.z))>2) continue;
    obstacles.push({x:car.x,z:car.z,c:Math.cos(car.heading),s:Math.sin(car.heading),
      w:(car.wid ?? 1.9)/2 + clearance,l:(car.len ?? 4.8)/2 + clearance});
  }
  function blocked(x,z) {
    for (const o of obstacles) {
      const dx=x-o.x, dz=z-o.z;
      if (Math.abs(dx*o.c-dz*o.s)<o.w && Math.abs(dx*o.s+dz*o.c)<o.l) return true;
    }
    return !!world?.buildingHitAt?.(x,service.peds.groundAt(x,z)+.85,z);
  }
  function clear(a,b) {
    const n=Math.ceil(Math.hypot(a.x-b.x,a.z-b.z)/.49);
    for(let i=1;i<n;i++) if (blocked(a.x+(b.x-a.x)*i/n,a.z+(b.z-a.z)*i/n)) return false;
    return true;
  }
  if (strict && blocked(to.x,to.z)) return null;
  if (clear(from,to)) return [to];
  const stride = clearance>.4 ? .88 : .68;
  const queue = [], costs = new Map(), walls = new Set();
  let end = null;
  function add(i,j,g,prev) {
    const id = i*1024+j;
    if (walls.has(id) || g >= (costs.get(id) ?? Infinity)) return;
    const x = from.x+i*stride, z = from.z+j*stride;
    if (x<minX || x>maxX || z<minZ || z>maxZ) return;
    const left = Math.hypot(x-to.x,z-to.z);
    if (prev && (strict || left>.74) && blocked(x,z)) { walls.add(id); return; }
    costs.set(id,g);
    const f = g + 1.25*left;
    let k=queue.length;
    while (k && queue[k-1].f<f) k--;
    const item = {x,z,i,j,g,f,prev,left};
    queue.splice(k,0,item);
    if (!end || end.left>left) end=item;
  }
  add(0,0,0,null);
  for (let n=0;n<460 && queue.length && end.left>.74;n++) {
    const at = queue.pop();
    for(let i=-1;i<=1;i++) for(let j=-1;j<=1;j++)
      if(i||j) add(at.i+i,at.j+j,at.g+(i&&j?1.414:1)*stride,at);
  }
  if (strict && (end.left>.74 || !clear(end,to))) return null;
  const route=[to];
  for(let at=end; at?.prev; at=at.prev) {
    if (!clear(at.prev,route[0])) {
      route.unshift({x:at.x,z:at.z,heading:Math.atan2(at.x-route[0].x,at.z-route[0].z)});
    }
  }
  return route;
}
